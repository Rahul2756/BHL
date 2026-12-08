/**
 * Authorized CLI utility to provision a BFHL Team Lead (or Admin) account in MongoDB.
 * Usage:
 *   npm run provision:user -- --fullName="Rajesh Kumar" --username="rajesh.tl" --email="rajesh@bfhl-nh12.in" --password="StrongPassword@123" --role="team_lead"
 */
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { User } from '../models';
import { AuthService } from '../services/auth.service';

function getArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length).trim() : undefined;
}

async function main() {
  const fullName = getArg('fullName') || process.env.PROVISION_FULL_NAME;
  const username = getArg('username') || process.env.PROVISION_USERNAME;
  const email = getArg('email') || process.env.PROVISION_EMAIL;
  const password = getArg('password') || process.env.PROVISION_PASSWORD;
  const role = (getArg('role') || process.env.PROVISION_ROLE || 'team_lead') as 'team_lead' | 'admin';

  if (!fullName || !username || !email || !password) {
    console.error(
      'Usage: npm run provision:user -- --fullName="..." --username="..." --email="..." --password="..." [--role=team_lead]'
    );
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('Password must be at least 8 characters long.');
    process.exit(1);
  }

  await connectDatabase();
  if (mongoose.connection.readyState !== 1) {
    console.error('Cannot provision user: MongoDB is not connected. Check MONGODB_URI in backend/.env.');
    process.exit(1);
  }

  const passwordHash = await AuthService.hashPassword(password);
  const existing = await User.findOne({
    $or: [{ email: email.toLowerCase() }, { username: username.toLowerCase() }],
  });

  if (existing) {
    console.error(`Account already exists with username "${existing.username}" or email "${existing.email}".`);
    await disconnectDatabase();
    process.exit(1);
  }

  const user = await User.create({
    fullName,
    username: username.toLowerCase(),
    email: email.toLowerCase(),
    passwordHash,
    role,
    status: 'active',
  });

  console.log(`Provisioned ${user.role} account: ${user.fullName} (@${user.username} / ${user.email})`);
  await disconnectDatabase();
}

main().catch(async (err) => {
  console.error('Provisioning failed:', err);
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
