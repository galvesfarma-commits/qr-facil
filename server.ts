import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import cors from "cors";
import { MercadoPagoConfig, Payment } from 'mercadopago';
import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

const appAdmin = !admin.apps.length 
  ? admin.initializeApp({
      projectId: firebaseConfig.projectId,
      credential: admin.credential.applicationDefault()
    }) 
  : admin.app();

// Log identity for debugging
console.log(`[Firebase Admin] App Started properly.`);
console.log(`[Firebase Admin] Config Project: ${firebaseConfig.projectId}`);
console.log(`[Firebase Admin] Env Project: ${process.env.GOOGLE_CLOUD_PROJECT || 'unknown'}`);
console.log(`[Firebase Admin] Env Service Account: ${process.env.GOOGLE_APPLICATION_CREDENTIALS ? 'present' : 'missing'}`);

async function getFirestoreInstance() {
  const dbIdInConfig = firebaseConfig.firestoreDatabaseId;
  const configProjectId = firebaseConfig.projectId;
  const envProjectId = process.env.GOOGLE_CLOUD_PROJECT;
  
  // Create a priority list of project IDs to try
  const projectsToTry = [];
  if (configProjectId) projectsToTry.push(configProjectId);
  if (envProjectId && envProjectId !== configProjectId) projectsToTry.push(envProjectId);
  
  // Add some known common project prefixes if we're feeling desperate, 
  // but let's stick to these two for now.

  console.log(`[Firebase Admin] Discovery started. Project Candidates: ${projectsToTry.join(', ')}. Target DB: ${dbIdInConfig || "(default)"}`);

  // If we already have a functional dbAdmin, we might want to check it first, 
  // but let's stick to the discovery loop for now to be thorough.

  for (const pid of projectsToTry) {
    // Determine the app instance to use
    let targetApp: admin.app.App;
    const appName = `app-${pid}`;
    
    try {
      targetApp = admin.apps.find(a => a?.name === appName) || admin.initializeApp({
        projectId: pid,
        credential: admin.credential.applicationDefault()
      }, appName);
    } catch (err) {
      console.warn(`[Firebase Admin] Could not init app for project ${pid}:`, err);
      continue;
    }

    // Attempt 1: Custom Database in this project (if configured)
    if (dbIdInConfig && dbIdInConfig !== '(default)') {
      try {
        console.log(`[Firebase Admin] Trying Custom DB [${dbIdInConfig}] in Project [${pid}]`);
        const db = getFirestore(targetApp, dbIdInConfig);
        // Use a longer timeout for discovery
        await Promise.race([
          db.collection('_health_check').doc('status').get(),
          new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 3000))
        ]);
        console.log(`[Firebase Admin] SUCCESS: Connected to [${pid}/${dbIdInConfig}]`);
        return db;
      } catch (e: any) {
        console.warn(`[Firebase Admin] Failed [${pid}/${dbIdInConfig}] - Code: ${e.code}, Msg: ${e.message}`);
        // If it's a permission error, we might be using the wrong project or credentials.
      }
    }

    // Attempt 2: (default) Database in this project
    try {
      console.log(`[Firebase Admin] Trying (default) DB in Project [${pid}]`);
      const db = getFirestore(targetApp);
      await Promise.race([
        db.collection('_health_check').doc('status').get(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 3000))
      ]);
      console.log(`[Firebase Admin] SUCCESS: Connected to [${pid}/(default)]`);
      return db;
    } catch (e: any) {
      console.warn(`[Firebase Admin] Failed [${pid}/(default)] - Code: ${e.code}, Msg: ${e.message}`);
    }
  }

  // Attempt 3: Pure Default fallback
  try {
    console.log(`[Firebase Admin] Trying Pure Default Initialization (appAdmin baseline)`);
    const db = getFirestore(appAdmin);
    await db.collection('_health_check').doc('status').get();
    console.log(`[Firebase Admin] SUCCESS using appAdmin baseline.`);
    return db;
  } catch (e: any) {
    console.error(`[Firebase Admin] appAdmin baseline check failed: ${e.message}`);
  }

  console.error("[Firebase Admin] ALL DISCOVERY ATTEMPTS FAILED. Using config-based fallback.");
  const finalDbId = firebaseConfig.firestoreDatabaseId;
  if (finalDbId && finalDbId !== '(default)') {
    try {
      return getFirestore(appAdmin, finalDbId);
    } catch (e) {
      return getFirestore(appAdmin);
    }
  }
  return getFirestore(appAdmin);
}

let dbAdmin: admin.firestore.Firestore;
// Initialize immediately with the best guess from config
try {
  const dbId = firebaseConfig.firestoreDatabaseId;
  if (dbId && dbId !== '(default)') {
    dbAdmin = getFirestore(appAdmin, dbId);
  } else {
    dbAdmin = getFirestore(appAdmin);
  }
} catch (e) {
  console.error("[Firebase Admin] Bootstrap error:", e);
  dbAdmin = getFirestore(appAdmin);
}

async function startServer() {
  // Re-initialize with discovery
  try {
    dbAdmin = await getFirestoreInstance();
  } catch (e) {
    console.error("[Firebase Admin] Runtime initialization failed:", e);
  }

  const app = express();
  const PORT = 3000;

  app.use(express.json());
  app.use(cors());

  // API Route: Sync Access (For people who paid but lost the document/session)
  app.get("/api/sync-access/:userId", async (req, res) => {
    try {
      const { userId } = req.params;
      const { email } = req.query;
      console.log(`[API] RESTORE ACCESS attempt for User: ${userId}, Email: ${email}`);

      // 1. Basic lookup in Firestore first
      try {
        const dbInfo = (dbAdmin as any)._databaseId || (dbAdmin as any).databaseId || "(default)";
        const projInfo = (dbAdmin as any)._projectId || (dbAdmin as any).projectId || "unknown";
        console.log(`[API] Checking Firestore (Project: ${projInfo}, DB: ${dbInfo}) for User: ${userId}`);
        const userDoc = await dbAdmin.collection('users').doc(userId).get();
        if (userDoc.exists && userDoc.data()?.hasLifetimeAccess) {
          console.log(`[API] SUCCESS: User ${userId} already has access in DB.`);
          return res.json({ status: "ok", message: "Acesso já está ativo em sua conta." });
        }
      } catch (dbErr: any) {
        console.error(`[API] Sync DB Check failed (User: ${userId}). Error: ${dbErr.message}`);
        if (dbErr.code === 5 || dbErr.message.includes("NOT_FOUND")) {
          console.log("[API] Attempting emergency DB re-discovery in Sync Access...");
          dbAdmin = await getFirestoreInstance();
        }
      }

      const client = getMPClient();
      const payment = new Payment(client);
      let approvedPayment = null;

      // 2. Search by User ID (External Reference)
      try {
        console.log(`[API] Path A: Searching MP by external_reference: ${userId}`);
        const searchById = await (payment as any).search({
          filters: { external_reference: String(userId) }
        }).catch(() => (payment as any).search({ options: { qs: { external_reference: String(userId) } } }));

        if (searchById && searchById.results && searchById.results.length > 0) {
          approvedPayment = searchById.results.find((p: any) => p.status === 'approved');
        }
      } catch (e: any) {
        console.warn(`[API] MP Search by ID failed: ${e.message}`);
      }

      // 3. Fallback: Search by Email if provided and no approved payment yet
      if (!approvedPayment && email) {
        try {
          console.log(`[API] Path B: Searching MP by email: ${email}`);
          let searchByEmail: any = null;
          try {
            searchByEmail = await (payment as any).search({
              filters: { 'payer.email': String(email) }
            });
          } catch (e) {
            console.warn("[API] MP Search with 'filters' failed, trying 'options.qs'");
            searchByEmail = await (payment as any).search({
              options: { qs: { 'payer.email': String(email) } }
            });
          }

          if (searchByEmail && searchByEmail.results && searchByEmail.results.length > 0) {
            console.log(`[API] Found ${searchByEmail.results.length} payments under email ${email}`);
            approvedPayment = searchByEmail.results.find((p: any) => p.status === 'approved');
          }
        } catch (e: any) {
          console.warn(`[API] MP Search by Email failed: ${e.message}`);
        }
      }

      if (approvedPayment) {
        console.log(`[API] FOUND APPROVED PAYMENT: ${approvedPayment.id} (Status: ${approvedPayment.status})`);
        
        const paymentData = {
          email: approvedPayment.payer?.email || email || "",
          hasLifetimeAccess: true,
          payment_verified: true,
          payment_id: approvedPayment.id,
          payment_date: approvedPayment.date_approved || approvedPayment.date_created,
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        };

        try {
          // IMPORTANT: Link this found payment to the CURRENT userId
          await dbAdmin.collection('users').doc(userId).set(paymentData, { merge: true });
          await dbAdmin.collection('payments').doc(String(approvedPayment.id)).set({
            ...paymentData,
            userId: userId,
            verifiedVia: 'sync_restore_v3'
          }, { merge: true });
          
          console.log(`[API] Success: Account ${userId} activated via restore.`);
        } catch (dbUpdateErr: any) {
          console.error(`[API] Failed to update DB: ${dbUpdateErr.message}`);
          if (dbUpdateErr.code === 5 || dbUpdateErr.message.includes("NOT_FOUND")) {
             dbAdmin = await getFirestoreInstance();
             await dbAdmin.collection('users').doc(userId).set(paymentData, { merge: true });
          }
        }

        return res.json({ 
          status: "ok", 
          message: "Pagamento confirmado! Seu acesso Pro foi restaurado com sucesso.",
          details: { id: approvedPayment.id }
        });
      }

      res.status(404).json({ 
        error: "NOT_FOUND", 
        message: "Nenhum pagamento aprovado foi encontrado para seu usuário ou email. Verifique se o pagamento foi concluído corretamente." 
      });
    } catch (error: any) {
      console.error("[API] Sync Access CRITICAL Error:", error);
      res.status(500).json({ error: "Erro na verificação. Tente novamente em instantes." });
    }
  });

  // API Route: Health & DB Check
  app.get("/api/health-check", async (req, res) => {
    const results: any = {
      status: "trying",
      projectId: firebaseConfig.projectId,
      configDatabaseId: firebaseConfig.firestoreDatabaseId || "(default)",
      checks: []
    };

    // Check Default DB
    try {
      const dbDefault = getFirestore(appAdmin);
      await dbDefault.collection('_health_check').doc('status').get();
      results.checks.push({ db: "(default)", status: "connected" });
    } catch (e: any) {
      results.checks.push({ db: "(default)", status: "error", message: e.message, code: e.code });
    }

    // Check Config DB if different
    const dbId = firebaseConfig.firestoreDatabaseId;
    if (dbId && dbId !== '(default)') {
      try {
        const dbCustom = getFirestore(appAdmin, dbId);
        await dbCustom.collection('_health_check').doc('status').get();
        results.checks.push({ db: dbId, status: "connected" });
      } catch (e: any) {
        results.checks.push({ db: dbId, status: "error", message: e.message, code: e.code });
      }
    }

    const anyConnected = results.checks.some((c: any) => c.status === "connected");
    res.json({
      ...results,
      status: anyConnected ? "ok" : "error"
    });
  });

  // Helper for Mercado Pago initialization
  let mpClient: MercadoPagoConfig | null = null;
  const getMPClient = () => {
    if (!mpClient) {
      const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;
      if (!accessToken) {
        throw new Error("MERCADO_PAGO_ACCESS_TOKEN is not defined");
      }
      mpClient = new MercadoPagoConfig({ accessToken });
    }
    return mpClient;
  };

  // API Route: Create PIX Payment
  app.post("/api/create-payment", async (req, res) => {
    try {
      const { email, userId } = req.body;
      console.log(`[API] Create Payment attempt for User: ${userId}, Email: ${email}`);

      if (!userId) {
        return res.status(400).json({ error: "User ID is required for persistence across devices" });
      }

      // 1. Check if user already has access in Firestore
      try {
        const userDoc = await dbAdmin.collection('users').doc(userId).get();
        if (userDoc.exists && userDoc.data()?.hasLifetimeAccess) {
          console.log(`[API] User ${userId} already has access in DB.`);
          return res.status(400).json({ 
            error: "ALREADY_PAID", 
            message: "Você já possui acesso vitalício vinculado a esta conta." 
          });
        }
      } catch (dbError: any) {
        console.error("[API] DB Check Error during payment creation:", dbError.message);
        if (dbError.code === 5 || dbError.message.includes("NOT_FOUND")) {
          dbAdmin = await getFirestoreInstance();
        }
      }

      // 2. Double Check: See if they already paid via Mercado Pago (Email check)
      if (email) {
        try {
          console.log(`[API] Checking Mercado Pago for existing payments for ${email} BEFORE creating new one`);
          const client = getMPClient();
          const payment = new Payment(client);
          
          // Search by Email using broad search or filters
          let searchResult: any = null;
          try {
             console.log(`[API] Searching MP with payer.email: ${email}`);
             searchResult = await (payment as any).search({
               filters: { 'payer.email': String(email) }
             });
          } catch (e: any) {
             console.warn("[API] MP search with 'filters' failed, trying 'options.qs'", e.message);
             try {
               searchResult = await (payment as any).search({
                 options: { qs: { 'payer.email': String(email) } }
               });
             } catch (e2: any) {
               console.warn("[API] All MP email search attempts failed", e2.message);
             }
          }
          
          const approved = searchResult?.results?.find((p: any) => p.status === 'approved');
          if (approved) {
            console.log(`[API] FOUND PRIOR PAYMENT for ${email}! Granting access and blocking new payment.`);
            
            const pData = {
              email: email,
              hasLifetimeAccess: true,
              payment_verified: true,
              payment_id: approved.id,
              payment_date: approved.date_approved,
              updatedAt: admin.firestore.FieldValue.serverTimestamp()
            };
            
            await dbAdmin.collection('users').doc(userId).set(pData, { merge: true });
            
            return res.status(400).json({ 
              error: "ALREADY_PAID_RECOVERED", 
              message: "Identificamos um pagamento anterior aprovado para este email! Seu acesso Pro foi restaurado automaticamente. Recarregue a página." 
            });
          }
        } catch (mpCheckErr) {
          console.warn("[API] Optional MP pre-check failed:", (mpCheckErr as any).message);
        }
      }

      const client = getMPClient();
      const payment = new Payment(client);

      // Clean host for notification_url
      // In Cloud Run, req.get('host') is the correct external domain
      let host = req.get('host') || "";
      if (host.includes("localhost") || host.includes("127.0.0.1")) {
        console.warn("[API] Localhost detected. MP notification_url might be rejected.");
      }
      
      const protocol = (req.protocol === 'http' && host.includes('.run.app')) ? 'https' : req.protocol;
      // Ensure we don't have :3000 in the production URL
      const cleanHost = host.split(':')[0];
      const notificationUrl = `${protocol}://${cleanHost}/api/webhooks/mercadopago`;

      const body = {
        transaction_amount: 9.90,
        description: "Acesso vitalício ao QR Fácil",
        payment_method_id: "pix",
        external_reference: String(userId),
        payer: {
          email: email || "usuario@exemplo.com",
          first_name: "Cliente",
          last_name: "QR Fácil",
        },
        notification_url: notificationUrl,
      };

      console.log(`[API] Requesting PIX for ${userId} with Ext Ref: ${body.external_reference}`);
      const result = await payment.create({ body });
      console.log(`[API] Payment Created! MP_ID: ${result.id}, Status: ${result.status}, ExtRef: ${result.external_reference}`);
      
      // Save pending payment to DB
      try {
        await dbAdmin.collection('payments').doc(String(result.id)).set({
          payment_id: result.id,
          userId: userId,
          email: email,
          status: result.status,
          amount: 9.90,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          verified: false
        });
      } catch (saveErr) {
        console.error("[API] Error logging pending payment:", saveErr);
      }
      
      const qrCode = result.point_of_interaction?.transaction_data?.qr_code;
      const qrCodeBase64 = result.point_of_interaction?.transaction_data?.qr_code_base64;

      if (!qrCode || !qrCodeBase64) {
        console.error("Mercado Pago Response:", JSON.stringify(result, null, 2));
        const rawMessage = (result as any).message || "";
        
        if (String(result.status) === '400' || rawMessage.includes("COLLECTOR USER WITHOUT KEY ENABLED")) {
          throw new Error("COLLECTOR_MISSING_PIX_KEY: Sua conta Mercado Pago (recebedor) precisa de uma Chave PIX cadastrada para gerar QRs.");
        }

        if (rawMessage.includes("Financial Identity Use Case")) {
          throw new Error("FINANCIAL_IDENTITY_ERROR: O Mercado Pago exige que sua conta de vendedor esteja totalmente verificada (KYC) para aceitar pagamentos via PIX.");
        }
        
        throw new Error("Mercado Pago não retornou os dados do QR Code.");
      }

      res.json({
        id: result.id,
        status: result.status,
        qr_code: qrCode,
        qr_code_base64: qrCodeBase64
      });
    } catch (error: any) {
      console.error("Payment Creation Error:", error);
      let errorMessage = "Erro ao gerar pagamento";
      let detail = error.message;

      if (error.cause && Array.isArray(error.cause)) {
        detail = error.cause[0].description || detail;
      }

      res.status(500).json({ 
        error: errorMessage, 
        message: detail 
      });
    }
  });

  // API Route: Check Payment Status
  app.get("/api/check-payment/:id", async (req, res) => {
    try {
      const client = getMPClient();
      const payment = new Payment(client);
      const { id } = req.params;

      const result = await payment.get({ id });
      console.log(`[API] Checking payment ${id}. Status: ${result.status}, User: ${result.external_reference}`);
      
      // If payment is approved, update Firestore for cross-device persistence
      if (result.status === 'approved' && result.external_reference) {
        const userId = result.external_reference;
        const email = result.payer?.email;

        console.log(`[API] Payment ${id} APPROVED. Unlocking Pro for: ${userId}`);

        try {
          const dbInfo = (dbAdmin as any)._databaseId || (dbAdmin as any).databaseId || "(default)";
          console.log(`[API] Unlocking Pro (DB: ${dbInfo}) for: ${userId}`);
          
          const updateData = {
            email: email || "",
            hasLifetimeAccess: true,
            payment_verified: true,
            payment_id: result.id,
            payment_date: result.date_approved || admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          };

          // Update User
          await dbAdmin.collection('users').doc(userId).set(updateData, { merge: true });
          
          // Update Payment Log
          await dbAdmin.collection('payments').doc(String(result.id)).set({
            ...updateData,
            status: result.status,
            userId: userId,
            verifiedVia: 'check_polling'
          }, { merge: true });

          console.log(`[API] Success: ${userId} unlocked.`);
        } catch (dbWriteError) {
          console.error(`[API] CRITICAL DATABASE WRITE FAILED for ${userId}:`, dbWriteError);
        }
      }

      res.json({
        id: result.id,
        status: result.status,
        status_detail: result.status_detail
      });
    } catch (error: any) {
      console.error("[API] Payment Check Error:", error);
      res.status(500).json({ error: "Erro ao verificar pagamento" });
    }
  });

  // API Route: Reset Access (FOR TESTING/RESET ONLY)
  app.post("/api/reset-access/:userId", async (req, res) => {
    try {
      const { userId } = req.params;
      const dbInfo = (dbAdmin as any)._databaseId || (dbAdmin as any).databaseId || "(default)";
      console.log(`[API] RESET ACCESS requested for User ID: ${userId} (DB: ${dbInfo})`);
      
      await dbAdmin.collection('users').doc(userId).set({
        hasLifetimeAccess: false,
        resetAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      
      res.json({ status: "ok", message: "Acesso resetado com sucesso." });
    } catch (error: any) {
      console.error("[API] Reset Access Error:", error);
      res.status(500).json({ error: "Erro ao resetar acesso." });
    }
  });

  // API Route: Debug Info
  app.get("/api/admin/debug-db", async (req, res) => {
    try {
      const dbInfo: any = {
        projectId: (dbAdmin as any)._projectId || (dbAdmin as any).projectId || "unknown",
        databaseId: (dbAdmin as any)._databaseId || (dbAdmin as any).databaseId || "(default)",
        envProject: process.env.GOOGLE_CLOUD_PROJECT,
        configProject: firebaseConfig.projectId,
        configDatabase: firebaseConfig.firestoreDatabaseId,
        apps: admin.apps.map(a => a?.name)
      };

      try {
        const collections = await dbAdmin.listCollections();
        dbInfo.collectionsFound = collections.map(c => c.id);
        dbInfo.health = "ok";
      } catch (e: any) {
        dbInfo.health = "error";
        dbInfo.error = e.message;
        dbInfo.code = e.code;
      }

      res.json(dbInfo);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // API Route: Mercado Pago Webhook
  app.post("/api/webhooks/mercadopago", async (req, res) => {
    try {
      const { type, data } = req.body;
      console.log(`[Webhook] Received MP Webhook: type=${type}, id=${data?.id}`);

      if (type === 'payment' && data?.id) {
        const client = getMPClient();
        const payment = new Payment(client);
        const result = await payment.get({ id: data.id });
        
        if (result.status === 'approved' && result.external_reference) {
          const userId = result.external_reference;
          const dbInfo = (dbAdmin as any)._databaseId || (dbAdmin as any).databaseId || "(default)";
          console.log(`[Webhook] Payment ${data.id} APPROVED! Updating ${userId} (DB: ${dbInfo})`);
          
          const updateData = {
            hasLifetimeAccess: true,
            payment_verified: true,
            payment_id: result.id,
            payment_date: result.date_approved || admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          };

          await dbAdmin.collection('users').doc(userId).set(updateData, { merge: true });
          await dbAdmin.collection('payments').doc(String(result.id)).set({
            ...updateData,
            status: result.status,
            userId: userId,
            verifiedVia: 'webhook'
          }, { merge: true });
        }
      }
      
      res.sendStatus(200);
    } catch (error: any) {
      console.error("[Webhook] Error processing Mercado Pago notification:", error.message);
      res.sendStatus(500);
    }
  });

  // Catch-all for unknown /api routes to prevent HTML fallback
  app.all("/api/*", (req, res) => {
    res.status(404).json({ 
      error: "ENDPOINT_NOT_FOUND", 
      message: `Endpoint JSON não encontrado: ${req.method} ${req.path}` 
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
