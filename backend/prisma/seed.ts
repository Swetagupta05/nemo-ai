import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { seedDemoDataForUser } from '../src/services/demoSeed';

async function main() {
  const demoEmail = 'demo@nemo.finance';
  const passwordHash = await bcrypt.hash('demo-nemo-2026', 10);

  const user = await prisma.user.upsert({
    where: { email: demoEmail },
    update: {},
    create: {
      email: demoEmail,
      passwordHash,
      isDemo: true,
      profile: {
        create: {
          name: 'Aarav (Demo)',
          ageRange: '25-34',
          employmentStatus: 'Employed full-time',
          occupation: 'Product Designer',
          currency: 'INR',
        },
      },
      financialProfile: {
        create: {
          onboardingCompleted: true,
          onboardingStep: 6,
        },
      },
      notificationPreference: { create: {} },
    },
  });

  await seedDemoDataForUser(user.id);
  console.log('Seeded demo user:', demoEmail);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
