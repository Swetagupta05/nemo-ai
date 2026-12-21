import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';

const app = createApp();

function buildMinimalPdfBuffer(lines: string[]): Buffer {
  const escaped = lines.map((l) => l.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'));
  const textOps = escaped
    .map((l, idx) => `BT /F1 10 Tf 50 ${740 - idx * 16} Td (${l}) Tj ET`)
    .join('\n');
  const streamLen = Buffer.byteLength(textOps, 'utf8');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamLen} >>\nstream\n${textOps}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

describe('Nemo AI Backend End-to-End API', () => {
  const uniqueSuffix = Date.now();
  const userAEmail = `alice_${uniqueSuffix}@nemo.test`;
  const userBEmail = `bob_${uniqueSuffix}@nemo.test`;
  let tokenA = '';
  let tokenB = '';

  beforeAll(async () => {
    await prisma.$connect();
  });

  it('health endpoint responds ok without exposing secrets', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(JSON.stringify(res.body)).not.toContain('JWT_SECRET');
  });

  it('blocks protected routes without auth token', async () => {
    const res = await request(app).get('/api/dashboard');
    expect(res.status).toBe(401);
  });

  it('enforces strong 8+ char password policy, rejects user enumeration on login, and revokes tokens on logout', async () => {
    const weakShort = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: userAEmail,
      password: 'Mint!92',
    });
    expect(weakShort.status).toBe(400);
    expect(weakShort.body.error.code).toBe('WEAK_PASSWORD');
    expect(weakShort.body.error.message).toContain('8 characters');

    const weakCommon = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: userAEmail,
      password: 'password123',
    });
    expect(weakCommon.status).toBe(400);

    const weakRepeated = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: userAEmail,
      password: 'aaaa!92Mint',
    });
    expect(weakRepeated.status).toBe(400);

    const weakSequential = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: userAEmail,
      password: 'Mint12345!',
    });
    expect(weakSequential.status).toBe(400);

    const weakNumeric = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: userAEmail,
      password: '95173826',
    });
    expect(weakNumeric.status).toBe(400);

    const weakContainsName = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: userAEmail,
      password: 'Alice!2026',
    });
    expect(weakContainsName.status).toBe(400);

    // Valid 8-character strong password (non-sequential, non-repeated, not common, not numeric, no name/email)
    const strongPassA = 'Mint!84K';
    const strongPassB = 'Cedar!92Q';

    const regA = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: `  ${userAEmail.toUpperCase()}  `,
      password: strongPassA,
    });
    expect(regA.status).toBe(201);
    expect(regA.body.token).toBeTruthy();
    expect(regA.body.user.email).toBe(userAEmail);

    const dup = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: userAEmail,
      password: strongPassA,
    });
    expect(dup.status).toBe(409);

    // Unknown email and wrong password return identical generic message (anti-enumeration)
    const unknownLogin = await request(app).post('/api/auth/login').send({
      email: `nonexistent_${uniqueSuffix}@nemo.test`,
      password: strongPassA,
    });
    expect(unknownLogin.status).toBe(401);

    const badLogin = await request(app).post('/api/auth/login').send({
      email: userAEmail,
      password: 'Wrong-Password-999!',
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.error.message).toBe(unknownLogin.body.error.message);

    // Logout immediately revokes token on server
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${regA.body.token}`);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${regA.body.token}`);
    expect(afterLogout.status).toBe(401);

    const loginA = await request(app).post('/api/auth/login').send({
      email: userAEmail,
      password: strongPassA,
    });
    expect(loginA.status).toBe(200);
    tokenA = loginA.body.token;

    const regB = await request(app).post('/api/auth/register').send({
      name: 'Bob',
      email: userBEmail,
      password: strongPassB,
    });
    expect(regB.status).toBe(201);
    tokenB = regB.body.token;
  });

  it('asks AI with missing financial data and receives an honest clarification without invented numbers', async () => {
    const aiRes = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'How much money do I have left this month?' });

    expect(aiRes.status).toBe(200);
    expect(aiRes.body.assistantMessage.content.toLowerCase()).toContain("don't have");
  });

  it('persists resumable financial onboarding without requiring a PDF', async () => {
    const step1 = await request(app)
      .put('/api/financial-profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        onboardingStep: 2,
        onboardingCompleted: false,
        monthlyIncomeEstimate: 80000,
        primaryIncomeSource: 'Salary',
        payFrequency: 'monthly',
      });
    expect(step1.status).toBe(200);
    expect(step1.body.financialProfile.onboardingStep).toBe(2);

    const complete = await request(app)
      .put('/api/financial-profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        onboardingStep: 6,
        onboardingCompleted: true,
        currentSavings: 50000,
        monthlyDebtRepayment: 5000,
        goals: ['Build savings'],
      });
    expect(complete.status).toBe(200);
    expect(complete.body.financialProfile.onboardingCompleted).toBe(true);
  });

  it('executes full Income, Expense, Budget, and Savings CRUD and enforces user isolation', async () => {
    const nowIso = new Date().toISOString();

    const incRes = await request(app)
      .post('/api/income')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        amount: 80000,
        source: 'Tech Salary',
        frequency: 'monthly',
        receivedAt: nowIso,
      });
    expect(incRes.status).toBe(201);

    const txHousing = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        type: 'expense',
        amount: 20000,
        category: 'Housing',
        description: 'Apartment Rent',
        occurredAt: nowIso,
        isRecurring: true,
      });
    expect(txHousing.status).toBe(201);

    const txShopping = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        type: 'expense',
        amount: 4200,
        category: 'Shopping',
        description: 'Shoes Order',
        occurredAt: nowIso,
      });
    expect(txShopping.status).toBe(201);

    // Cross-user isolation: User B cannot modify or delete User A's transaction (403)
    const hijackPatch = await request(app)
      .patch(`/api/transactions/${txShopping.body.transaction.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ amount: 1 });
    expect(hijackPatch.status).toBe(403);

    const hijack = await request(app)
      .delete(`/api/transactions/${txShopping.body.transaction.id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(hijack.status).toBe(403);

    // Client-supplied userId in body cannot override authenticated User B identity
    const spoofTx = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        userId: 'fake_user_id_override',
        type: 'expense',
        amount: 99,
        category: 'Other',
        description: 'Bob Own Item',
        occurredAt: nowIso,
      });
    expect(spoofTx.status).toBe(201);
    expect(spoofTx.body.transaction.userId).not.toBe('fake_user_id_override');

    // Budget
    const budgetRes = await request(app)
      .post('/api/budgets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ category: 'Shopping', monthlyLimit: 3500 });
    expect(budgetRes.status).toBe(201);

    const hijackBudget = await request(app)
      .patch(`/api/budgets/${budgetRes.body.budget.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ monthlyLimit: 99999 });
    expect(hijackBudget.status).toBe(403);

    // Savings goal + contribution
    const goalRes = await request(app)
      .post('/api/savings-goals')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Emergency Fund', targetAmount: 100000, currentAmount: 40000 });
    expect(goalRes.status).toBe(201);

    const hijackGoal = await request(app)
      .delete(`/api/savings-goals/${goalRes.body.goal.id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(hijackGoal.status).toBe(403);

    const contribRes = await request(app)
      .post(`/api/savings-goals/${goalRes.body.goal.id}/contributions`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ amount: 10000, note: 'Bonus saved' });
    expect(contribRes.status).toBe(201);
    expect(contribRes.body.goal.currentAmount).toBe(50000);

    // Dashboard deterministic numbers check:
    // Income = 80000, Expenses = 24200, Debt = 5000 => availableThisMonth = 50800
    const dash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(dash.status).toBe(200);
    expect(dash.body.summary.totals.recordedMonthlyIncome).toBe(80000);
    expect(dash.body.summary.totals.recordedMonthlyExpenses).toBe(24200);
    expect(dash.body.summary.totals.availableThisMonth).toBe(50800);
    expect(dash.body.summary.categoryBreakdown[0].category).toBe('Housing');
    expect(dash.body.insights.length).toBeGreaterThan(0);
  });

  it('rejects invalid non-PDF uploads and parses + confirms a valid PDF bank statement', async () => {
    const badUpload = await request(app)
      .post('/api/statements/upload')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('statement', Buffer.from('not a pdf'), {
        filename: 'fake.txt',
        contentType: 'text/plain',
      });
    expect(badUpload.status).toBe(400);

    const todayStr = new Date().toISOString().slice(0, 10);
    const pdfBuf = buildMinimalPdfBuffer([
      'BANK STATEMENT SUMMARY',
      `${todayStr} Swiggy Instamart Groceries 1250.00 Dr`,
      `${todayStr} Netflix Subscription 649.00 Dr`,
      `${todayStr} Freelance Payout 5000.00 Cr`,
    ]);

    const uploadRes = await request(app)
      .post('/api/statements/upload')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('statement', pdfBuf, {
        filename: 'statement.pdf',
        contentType: 'application/pdf',
      });

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.statement.status).toBe('ready_for_review');
    expect(uploadRes.body.statement.importedTransactions.length).toBeGreaterThanOrEqual(2);

    const firstRow = uploadRes.body.statement.importedTransactions[0];
    const editRow = await request(app)
      .patch(`/api/statements/${uploadRes.body.statement.id}/items/${firstRow.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ category: 'Groceries' });
    expect(editRow.status).toBe(200);

    const confirmRes = await request(app)
      .post(`/api/statements/${uploadRes.body.statement.id}/confirm`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.importedCount).toBeGreaterThanOrEqual(2);
  });

  it('handles AI grounded Q&A, follow-up, and approval-gated budget mutation (reject then approve)', async () => {
    // 1. Remaining monthly money
    const q1 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'How much money do I have left this month?' });
    expect(q1.status).toBe(200);
    expect(q1.body.assistantMessage.content).toContain('53,901');
    const convId = q1.body.conversationId;

    // 2. Largest expense
    const q2 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ conversationId: convId, message: 'Where am I spending most of my money?' });
    expect(q2.status).toBe(200);
    expect(q2.body.assistantMessage.content).toContain('Housing');

    // 3. Category spending
    const q3 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ conversationId: convId, message: 'How much am I spending on Shopping?' });
    expect(q3.status).toBe(200);
    expect(q3.body.assistantMessage.content).toContain('4,200');

    // 4. Overspending check
    const q4 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ conversationId: convId, message: 'Am I spending more than I earn?' });
    expect(q4.status).toBe(200);
    expect(q4.body.assistantMessage.content.toLowerCase()).toContain('no');

    // 5. Savings suggestion
    const q5 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ conversationId: convId, message: 'How much should I save from my paycheck?' });
    expect(q5.status).toBe(200);
    expect(q5.body.assistantMessage.content).toContain('Emergency Fund');

    // 6. Propose budget change
    const q6 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ conversationId: convId, message: 'Reduce my Shopping budget to ₹3,000' });
    expect(q6.status).toBe(200);
    expect(q6.body.assistantMessage.pendingAction).toBeTruthy();
    expect(q6.body.assistantMessage.pendingAction.oldValues.monthlyLimit).toBe(3500);
    expect(q6.body.assistantMessage.pendingAction.newValues.monthlyLimit).toBe(3000);

    // 7. Reject first -> verify budget remains 3500
    const rej = await request(app)
      .post('/api/ai/actions/confirm')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ messageId: q6.body.assistantMessage.id, decision: 'reject' });
    expect(rej.status).toBe(200);
    expect(rej.body.status).toBe('rejected');

    const budgetsAfterReject = await request(app)
      .get('/api/budgets')
      .set('Authorization', `Bearer ${tokenA}`);
    const shopBudgetReject = budgetsAfterReject.body.budgets.find(
      (b: { category: string }) => b.category === 'Shopping'
    );
    expect(shopBudgetReject.monthlyLimit).toBe(3500);

    // 8. Request again and Approve -> verify budget updates to 3000
    const q7 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ conversationId: convId, message: 'Reduce my Shopping budget to ₹3,000' });
    const appRes = await request(app)
      .post('/api/ai/actions/confirm')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ messageId: q7.body.assistantMessage.id, decision: 'approve' });
    expect(appRes.status).toBe(200);
    expect(appRes.body.status).toBe('approved');

    const budgetsAfterApprove = await request(app)
      .get('/api/budgets')
      .set('Authorization', `Bearer ${tokenA}`);
    const shopBudgetApprove = budgetsAfterApprove.body.budgets.find(
      (b: { category: string }) => b.category === 'Shopping'
    );
    expect(shopBudgetApprove.monthlyLimit).toBe(3000);

    // 9. Conversation history & delete
    const listConvs = await request(app)
      .get('/api/conversations')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listConvs.status).toBe(200);
    expect(listConvs.body.conversations.length).toBeGreaterThanOrEqual(2);

    const delConv = await request(app)
      .delete(`/api/conversations/${convId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(delConv.status).toBe(200);
  });

  it('persists notification preferences and supports demo login', async () => {
    const prefUpdate = await request(app)
      .put('/api/notifications/preferences')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ spendingLimitAlerts: false, monthlyBudgetReminders: true });
    expect(prefUpdate.status).toBe(200);
    expect(prefUpdate.body.preferences.spendingLimitAlerts).toBe(false);

    const demo = await request(app).post('/api/auth/demo');
    expect(demo.status).toBe(200);
    expect(demo.body.user.isDemo).toBe(true);

    // Phase 5 differentiators on demo user: daily check-in, milestones, affordability, savings simulator
    const demoDash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${demo.body.token}`);
    expect(demoDash.status).toBe(200);
    expect(demoDash.body.dailyCheckIn).toBeTruthy();
    expect(demoDash.body.dailyCheckIn.headline).toBeTruthy();
    expect(Array.isArray(demoDash.body.milestones)).toBe(true);
    expect(demoDash.body.milestones.some((m: { achieved: boolean }) => m.achieved)).toBe(true);

    const affordRes = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${demo.body.token}`)
      .send({ message: 'Can I afford to buy headphones for ₹4,500?' });
    expect(affordRes.status).toBe(200);
    expect(affordRes.body.assistantMessage.content.toLowerCase()).toContain('cashflow');
    expect(affordRes.body.assistantMessage.metrics.length).toBeGreaterThan(0);

    const simRes = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${demo.body.token}`)
      .send({ message: 'What if I save ₹2,000 more each month?' });
    expect(simRes.status).toBe(200);
    expect(simRes.body.assistantMessage.content.toLowerCase()).toContain('month');
    expect(simRes.body.assistantMessage.metrics.length).toBeGreaterThan(0);
  });

  it('routes all 10 required chatbot intents accurately without generic summary leakage', async () => {
    // Profile name present
    const m1 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'My name' });
    expect(m1.status).toBe(200);
    expect(m1.body.assistantMessage.intent).toBe('profile');
    expect(m1.body.assistantMessage.content).toContain('Alice');
    expect(m1.body.assistantMessage.content).not.toContain('monthly income is');

    // Profile view (no financial dump)
    const m2 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'Give me my profile view' });
    expect(m2.status).toBe(200);
    expect(m2.body.assistantMessage.intent).toBe('profile');
    expect(m2.body.assistantMessage.content).toContain(userAEmail);
    expect(m2.body.assistantMessage.content).not.toContain('remaining cash flow');

    // Hello
    const m3 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'Hello' });
    expect(m3.status).toBe(200);
    expect(m3.body.assistantMessage.intent).toBe('general_conversation');
    expect(m3.body.assistantMessage.content).toContain('Hello, Alice');

    // Remaining money
    const m4 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'How much money do I have left this month?' });
    expect(m4.status).toBe(200);
    expect(m4.body.assistantMessage.intent).toBe('financial_overview');
    expect(m4.body.assistantMessage.content).toContain('53,901');

    // Highest spending
    const m5 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'Where am I spending the most?' });
    expect(m5.status).toBe(200);
    expect(m5.body.assistantMessage.intent).toBe('financial_explanations');
    expect(m5.body.assistantMessage.content).toContain('Housing');

    // Latest transactions
    const m6 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'Show my latest transactions' });
    expect(m6.status).toBe(200);
    expect(m6.body.assistantMessage.intent).toBe('transactions');
    expect(m6.body.assistantMessage.content).toContain('Apartment Rent');

    // Savings
    const m7 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'How much have I saved?' });
    expect(m7.status).toBe(200);
    expect(m7.body.assistantMessage.intent).toBe('savings');
    expect(m7.body.assistantMessage.content).toContain('50,000');

    // Affordability
    const m8 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'Can I afford a ₹10,000 purchase?' });
    expect(m8.status).toBe(200);
    expect(m8.body.assistantMessage.intent).toBe('affordability');
    expect(m8.body.assistantMessage.content.toLowerCase()).toContain('cashflow');

    // Increase food budget (without amount -> asks target for Food & Dining)
    const m9 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'Increase my food budget' });
    expect(m9.status).toBe(200);
    expect(m9.body.assistantMessage.intent).toBe('budget_mutation');
    expect(m9.body.assistantMessage.content).toContain('Food & Dining');

    // Email address
    const m10 = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'What is my email address?' });
    expect(m10.status).toBe(200);
    expect(m10.body.assistantMessage.intent).toBe('profile');
    expect(m10.body.assistantMessage.content).toContain(userAEmail);

    // Cross-user conversation isolation (403)
    const hijackConv = await request(app)
      .get(`/api/conversations/${m1.body.conversationId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(hijackConv.status).toBe(403);

    // Missing profile name case
    await prisma.profile.update({ where: { userId: (await prisma.user.findUniqueOrThrow({ where: { email: userBEmail } })).id }, data: { name: '' } });
    const mMissingName = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ message: 'My name' });
    expect(mMissingName.status).toBe(200);
    expect(mMissingName.body.assistantMessage.content).toBe(
      "I don't have your name in your profile yet. You can add it in Settings."
    );
  });
});
