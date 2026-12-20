import { prisma } from '../lib/prisma';
import { getMonthKey } from './financeEngine';

export async function seedDemoDataForUser(userId: string): Promise<void> {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const monthKey = getMonthKey(now);

  const dayInMonth = (day: number) => new Date(Date.UTC(y, m, Math.min(day, 28), 10, 0, 0));
  const dayInPrevMonth = (day: number) => new Date(Date.UTC(y, m - 1, Math.min(day, 28), 10, 0, 0));

  await prisma.financialProfile.upsert({
    where: { userId },
    update: {
      onboardingCompleted: true,
      onboardingStep: 6,
      monthlyIncomeEstimate: 85000,
      primaryIncomeSource: 'Salary',
      additionalIncomeSources: JSON.stringify(['Freelance UI Design']),
      payFrequency: 'monthly',
      nextPayDate: new Date(Date.UTC(y, m + 1, 1)),
      baselineExpensesJson: JSON.stringify({
        Housing: 22000,
        Groceries: 7500,
        Transportation: 3200,
        Utilities: 2800,
        Shopping: 3500,
        Subscriptions: 1500,
      }),
      currentSavings: 145000,
      existingDebt: 60000,
      monthlyDebtRepayment: 5000,
      otherCommitments: 2500,
      goalsJson: JSON.stringify(['Build savings', 'Reduce unnecessary spending', 'Save for a major purchase']),
      challengesJson: JSON.stringify(['Spending more than planned', 'Difficulty saving']),
      openingBalance: null,
    },
    create: {
      userId,
      onboardingCompleted: true,
      onboardingStep: 6,
      monthlyIncomeEstimate: 85000,
      primaryIncomeSource: 'Salary',
      additionalIncomeSources: JSON.stringify(['Freelance UI Design']),
      payFrequency: 'monthly',
      nextPayDate: new Date(Date.UTC(y, m + 1, 1)),
      baselineExpensesJson: JSON.stringify({
        Housing: 22000,
        Groceries: 7500,
        Transportation: 3200,
        Utilities: 2800,
        Shopping: 3500,
        Subscriptions: 1500,
      }),
      currentSavings: 145000,
      existingDebt: 60000,
      monthlyDebtRepayment: 5000,
      otherCommitments: 2500,
      goalsJson: JSON.stringify(['Build savings', 'Reduce unnecessary spending', 'Save for a major purchase']),
      challengesJson: JSON.stringify(['Spending more than planned', 'Difficulty saving']),
    },
  });

  // Clear old demo records if re-seeding
  await Promise.all([
    prisma.income.deleteMany({ where: { userId } }),
    prisma.transaction.deleteMany({ where: { userId } }),
    prisma.budget.deleteMany({ where: { userId } }),
    prisma.savingsGoal.deleteMany({ where: { userId } }),
  ]);

  await prisma.income.createMany({
    data: [
      {
        userId,
        amount: 75000,
        source: 'Product Designer Salary',
        frequency: 'monthly',
        receivedAt: dayInMonth(1),
        isRecurring: true,
        sourceType: 'manual',
      },
      {
        userId,
        amount: 10000,
        source: 'Weekend Design Sprint',
        frequency: 'one-time',
        receivedAt: dayInMonth(8),
        isRecurring: false,
        sourceType: 'manual',
      },
    ],
  });

  await prisma.transaction.createMany({
    data: [
      {
        userId,
        type: 'expense',
        amount: 22000,
        category: 'Housing',
        description: 'Monthly Apartment Rent',
        merchant: 'Greenview Residency',
        occurredAt: dayInMonth(2),
        isRecurring: true,
        sourceType: 'manual',
      },
      {
        userId,
        type: 'expense',
        amount: 4650,
        category: 'Groceries',
        description: 'BigBasket Weekly Groceries',
        merchant: 'BigBasket',
        occurredAt: dayInMonth(4),
        isRecurring: false,
        sourceType: 'manual',
      },
      {
        userId,
        type: 'expense',
        amount: 2850,
        category: 'Groceries',
        description: 'Fresh Produce & Dairy',
        merchant: 'Blinkit',
        occurredAt: dayInMonth(11),
        isRecurring: false,
        sourceType: 'manual',
      },
      {
        userId,
        type: 'expense',
        amount: 4200,
        category: 'Shopping',
        description: 'Running Shoes & Apparel',
        merchant: 'Myntra',
        occurredAt: dayInMonth(9),
        isRecurring: false,
        sourceType: 'manual',
      },
      {
        userId,
        type: 'expense',
        amount: 2450,
        category: 'Food & Dining',
        description: 'Team Lunch & Weekend Dinner',
        merchant: 'Swiggy',
        occurredAt: dayInMonth(12),
        isRecurring: false,
        sourceType: 'manual',
      },
      {
        userId,
        type: 'expense',
        amount: 2350,
        category: 'Utilities',
        description: 'Electricity & Fiber Broadband',
        merchant: 'BESCOM / Airtel',
        occurredAt: dayInMonth(5),
        isRecurring: true,
        sourceType: 'manual',
      },
      {
        userId,
        type: 'expense',
        amount: 1850,
        category: 'Transportation',
        description: 'Metro Pass & Cab Rides',
        merchant: 'Uber',
        occurredAt: dayInMonth(10),
        isRecurring: false,
        sourceType: 'manual',
      },
      {
        userId,
        type: 'expense',
        amount: 649,
        category: 'Subscriptions',
        description: 'Netflix Standard Plan',
        merchant: 'Netflix',
        occurredAt: dayInMonth(6),
        isRecurring: true,
        sourceType: 'manual',
      },
      {
        userId,
        type: 'expense',
        amount: 899,
        category: 'Subscriptions',
        description: 'Spotify + Cloud Storage',
        merchant: 'Spotify / Apple',
        occurredAt: dayInMonth(7),
        isRecurring: true,
        sourceType: 'manual',
      },
      {
        userId,
        type: 'expense',
        amount: 1200,
        category: 'Healthcare',
        description: 'Dental Checkup & Vitamins',
        merchant: 'Apollo Pharmacy',
        occurredAt: dayInMonth(14),
        isRecurring: false,
        sourceType: 'manual',
      },
      // Previous month data for month-over-month comparison
      {
        userId,
        type: 'income',
        amount: 75000,
        category: 'Income',
        description: 'Previous Month Salary',
        occurredAt: dayInPrevMonth(1),
        isRecurring: true,
        sourceType: 'manual',
      },
      {
        userId,
        type: 'expense',
        amount: 22000,
        category: 'Housing',
        description: 'Previous Month Rent',
        occurredAt: dayInPrevMonth(2),
        isRecurring: true,
        sourceType: 'manual',
      },
      {
        userId,
        type: 'expense',
        amount: 16400,
        category: 'Shopping',
        description: 'Laptop Desk & Ergonomic Chair',
        occurredAt: dayInPrevMonth(15),
        isRecurring: false,
        sourceType: 'manual',
      },
    ],
  });

  await prisma.budget.createMany({
    data: [
      { userId, category: 'OVERALL', monthlyLimit: 50000, monthKey, alertThreshold: 80 },
      { userId, category: 'Housing', monthlyLimit: 22000, monthKey, alertThreshold: 95 },
      { userId, category: 'Groceries', monthlyLimit: 9000, monthKey, alertThreshold: 80 },
      { userId, category: 'Shopping', monthlyLimit: 3500, monthKey, alertThreshold: 80 },
      { userId, category: 'Food & Dining', monthlyLimit: 4000, monthKey, alertThreshold: 80 },
      { userId, category: 'Subscriptions', monthlyLimit: 2000, monthKey, alertThreshold: 80 },
    ],
  });

  const emergencyGoal = await prisma.savingsGoal.create({
    data: {
      userId,
      title: '6-Month Emergency Fund',
      targetAmount: 250000,
      currentAmount: 145000,
      targetDate: new Date(Date.UTC(y + 1, 5, 1)),
      category: 'Emergency',
      status: 'active',
    },
  });

  await prisma.savingsGoal.create({
    data: {
      userId,
      title: 'Japan Autumn Trip',
      targetAmount: 120000,
      currentAmount: 42000,
      targetDate: new Date(Date.UTC(y + 1, 9, 15)),
      category: 'Travel',
      status: 'active',
    },
  });

  await prisma.savingsContribution.create({
    data: {
      userId,
      goalId: emergencyGoal.id,
      amount: 15000,
      contributedAt: dayInMonth(3),
      note: 'Monthly automated transfer',
    },
  });
}
