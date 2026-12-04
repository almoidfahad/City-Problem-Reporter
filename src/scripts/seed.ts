/**
 * Database seed — `npm run seed`
 *
 * Creates (idempotently):
 *   • the admin account   (SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD, default admin@city.com / Admin@1234)
 *   • a demo citizen      (citizen@city.com / Citizen@1234) plus two more sample citizens
 *   • 10 sample complaints around Dhaka with realistic statuses, priorities,
 *     admin notes and a full status timeline, spread over the last ~5 months
 *     so the admin charts have data.
 *
 * Re-running is safe: existing users are kept (only their role is corrected)
 * and sample complaints are inserted only when the demo citizens have none.
 *
 * Flags:
 *   --reset   reset the seeded users' passwords and re-create the sample complaints
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { env } from '../config/env';
import { supabaseAdmin } from '../config/supabase';
import { deleteComplaintImage, ensureBuckets } from '../services/storage.service';
import type {
  ComplaintCategory,
  ComplaintInsert,
  ComplaintPriority,
  ComplaintStatus,
  StatusLogInsert,
  UserRole,
} from '../types/supabase.types';
import { db } from '../utils/db';

const BCRYPT_ROUNDS = 12;
const RESET = process.argv.includes('--reset');
const DAY = 86_400_000;

interface SeedUser {
  key: 'admin' | 'citizen' | 'rahim' | 'nusrat';
  name: string;
  email: string;
  password: string;
  phone: string | null;
  role: UserRole;
}

const USERS: SeedUser[] = [
  { key: 'admin', name: 'City Admin', email: env.SEED_ADMIN_EMAIL.toLowerCase(), password: env.SEED_ADMIN_PASSWORD, phone: null, role: 'ADMIN' },
  { key: 'citizen', name: 'Demo Citizen', email: 'citizen@city.com', password: 'Citizen@1234', phone: '01711000000', role: 'CITIZEN' },
  { key: 'rahim', name: 'Rahim Uddin', email: 'rahim@example.com', password: 'Citizen@1234', phone: '01811000000', role: 'CITIZEN' },
  { key: 'nusrat', name: 'Nusrat Jahan', email: 'nusrat@example.com', password: 'Citizen@1234', phone: null, role: 'CITIZEN' },
];

/** One sample complaint plus the status path it travelled. */
interface SampleComplaint {
  owner: 'citizen' | 'rahim' | 'nusrat';
  title: string;
  description: string;
  category: ComplaintCategory;
  priority: ComplaintPriority;
  latitude: number;
  longitude: number;
  address: string;
  daysAgo: number;
  /** Status transitions after creation: [status, days after creation, note]. */
  path: [ComplaintStatus, number, string][];
  adminNote?: string;
}

const SAMPLES: SampleComplaint[] = [
  {
    owner: 'citizen',
    title: 'Large pothole at Mirpur 10 roundabout',
    description:
      'A deep pothole has formed right at the Mirpur 10 roundabout near the metro pillar. Rickshaws and CNGs swerve suddenly to avoid it and two motorbikes slipped last week.',
    category: 'POTHOLE',
    priority: 'HIGH',
    latitude: 23.8069,
    longitude: 90.3687,
    address: 'Mirpur 10 Roundabout, Mirpur, Dhaka 1216',
    daysAgo: 142,
    path: [
      ['IN_PROGRESS', 2, 'Road maintenance team assigned.'],
      ['RESOLVED', 9, 'Pothole filled and the surface re-carpeted.'],
    ],
    adminNote: 'Repaired by DNCC road maintenance division. Thank you for reporting!',
  },
  {
    owner: 'rahim',
    title: 'Garbage piling up beside Dhanmondi Lake road',
    description:
      'Household waste has not been collected for five days on Road 8/A beside the lake. The pile now blocks half the footpath and smells terrible, especially in the afternoon.',
    category: 'GARBAGE',
    priority: 'MEDIUM',
    latitude: 23.7461,
    longitude: 90.3742,
    address: 'Road 8/A, Dhanmondi, Dhaka 1209',
    daysAgo: 118,
    path: [
      ['IN_PROGRESS', 1, 'Waste collection contractor notified.'],
      ['RESOLVED', 3, 'Area cleaned; daily pickup schedule restored.'],
    ],
    adminNote: 'Collection schedule for this block has been fixed to every morning at 7 AM.',
  },
  {
    owner: 'nusrat',
    title: 'Severe waterlogging after rain at Shantinagar',
    description:
      'Even after 30 minutes of rain the whole Shantinagar intersection goes knee-deep under water. Shops get flooded and children cannot walk to school. The drain inlets look completely blocked.',
    category: 'WATERLOGGING',
    priority: 'HIGH',
    latitude: 23.7389,
    longitude: 90.4146,
    address: 'Shantinagar Intersection, Dhaka 1217',
    daysAgo: 96,
    path: [['IN_PROGRESS', 4, 'Drain cleaning crew scheduled; larger pipe upgrade under review.']],
    adminNote: 'Drain inlets cleared. A culvert upgrade is planned for the dry season.',
  },
  {
    owner: 'citizen',
    title: 'Streetlights not working on Gulshan Avenue',
    description:
      'Four consecutive streetlights between Gulshan 1 and Gulshan 2 circle have been off for over a week. The stretch is very dark at night and feels unsafe for pedestrians.',
    category: 'STREETLIGHT',
    priority: 'MEDIUM',
    latitude: 23.7861,
    longitude: 90.4152,
    address: 'Gulshan Avenue, Gulshan 1, Dhaka 1212',
    daysAgo: 74,
    path: [
      ['IN_PROGRESS', 1, 'Electrical team dispatched.'],
      ['RESOLVED', 2, 'Faulty cable replaced; all four lights working.'],
    ],
  },
  {
    owner: 'rahim',
    title: 'Overflowing sewage line in Old Dhaka',
    description:
      'The sewage manhole on Lalbagh Road keeps overflowing onto the street. Dirty water flows in front of houses and a mosque. It has been like this for almost two weeks now.',
    category: 'SEWAGE',
    priority: 'HIGH',
    latitude: 23.7189,
    longitude: 90.3883,
    address: 'Lalbagh Road, Lalbagh, Dhaka 1211',
    daysAgo: 51,
    path: [['IN_PROGRESS', 3, 'Forwarded to Dhaka WASA; jetting machine requested.']],
  },
  {
    owner: 'nusrat',
    title: 'Broken footpath slabs near Farmgate',
    description:
      'Several concrete slabs on the footpath near the Farmgate foot over-bridge are broken and some are missing. People are forced to walk on the busy road.',
    category: 'OTHER',
    priority: 'LOW',
    latitude: 23.7577,
    longitude: 90.3897,
    address: 'Farmgate, Tejgaon, Dhaka 1215',
    daysAgo: 33,
    path: [['REJECTED', 2, 'This footpath falls under the Roads & Highways Department; please report it to them.']],
  },
  {
    owner: 'citizen',
    title: 'Pothole cluster on Mohammadpur Ring Road',
    description:
      'A series of potholes on Ring Road in front of Shia Mosque fill with water and are invisible at night. Several rickshaws have overturned here recently.',
    category: 'POTHOLE',
    priority: 'MEDIUM',
    latitude: 23.7656,
    longitude: 90.3586,
    address: 'Ring Road, Mohammadpur, Dhaka 1207',
    daysAgo: 18,
    path: [],
  },
  {
    owner: 'rahim',
    title: 'Garbage dumped on Uttara Sector 7 park corner',
    description:
      'People have started dumping garbage at the corner of the Sector 7 park. Crows and stray dogs spread the waste everywhere and children no longer play there.',
    category: 'GARBAGE',
    priority: 'LOW',
    latitude: 23.8693,
    longitude: 90.3984,
    address: 'Sector 7 Park, Uttara, Dhaka 1230',
    daysAgo: 9,
    path: [['IN_PROGRESS', 1, 'Cleaning scheduled and a "No dumping" signboard ordered.']],
  },
  {
    owner: 'nusrat',
    title: 'Streetlight pole leaning dangerously at Banani',
    description:
      'A streetlight pole on Banani Road 11 is leaning at an angle after a truck hit it. Wires are hanging low and it could fall on passers-by any time.',
    category: 'STREETLIGHT',
    priority: 'HIGH',
    latitude: 23.7937,
    longitude: 90.4066,
    address: 'Road 11, Banani, Dhaka 1213',
    daysAgo: 4,
    path: [],
  },
  {
    owner: 'citizen',
    title: 'Clogged drain causing water on Bashundhara road',
    description:
      'The roadside drain in Block C is clogged with plastic and silt. Water stays on the road for days after any rain and mosquitoes are breeding there.',
    category: 'WATERLOGGING',
    priority: 'MEDIUM',
    latitude: 23.8193,
    longitude: 90.4526,
    address: 'Block C, Bashundhara R/A, Dhaka 1229',
    daysAgo: 1,
    path: [],
  },
];

async function upsertUser(u: SeedUser): Promise<string> {
  const existing = await db(
    supabaseAdmin.from('users').select('id, role').eq('email', u.email).maybeSingle(),
    'Find seed user',
  );
  if (existing) {
    const patch: { role?: UserRole; password?: string; is_banned?: boolean } = {};
    if (existing.role !== u.role) patch.role = u.role;
    if (RESET) {
      patch.password = await bcrypt.hash(u.password, BCRYPT_ROUNDS);
      patch.is_banned = false;
    }
    if (Object.keys(patch).length) {
      await db(supabaseAdmin.from('users').update(patch).eq('id', existing.id), 'Update seed user');
    }
    console.log(`  ✓ ${u.role.padEnd(7)} ${u.email} (exists${RESET ? ', password reset' : ''})`);
    return existing.id;
  }
  const created = await db(
    supabaseAdmin
      .from('users')
      .insert({
        name: u.name,
        email: u.email,
        password: await bcrypt.hash(u.password, BCRYPT_ROUNDS),
        phone: u.phone,
        role: u.role,
      })
      .select('id')
      .single(),
    'Create seed user',
  );
  console.log(`  + ${u.role.padEnd(7)} ${u.email}`);
  return created.id;
}

async function seedComplaints(ids: Record<SeedUser['key'], string>) {
  const citizenIds = [ids.citizen, ids.rahim, ids.nusrat];
  const { count } = await supabaseAdmin
    .from('complaints')
    .select('id', { count: 'exact', head: true })
    .in('user_id', citizenIds);

  if ((count ?? 0) > 0 && !RESET) {
    console.log(`  • ${count} sample complaint(s) already exist — skipping (use --reset to recreate)`);
    return;
  }
  if (RESET) {
    // Remove stored photos first so Storage does not keep orphaned files.
    const withImages = await db(
      supabaseAdmin.from('complaints').select('image_url').in('user_id', citizenIds).not('image_url', 'is', null),
      'List old sample images',
    );
    for (const { image_url } of withImages) if (image_url) await deleteComplaintImage(image_url);
    await db(supabaseAdmin.from('complaints').delete().in('user_id', citizenIds), 'Delete old sample complaints');
    console.log('  • removed previous sample complaints');
  }

  const now = Date.now();
  let inserted = 0;
  for (const s of SAMPLES) {
    const createdAt = new Date(now - s.daysAgo * DAY - Math.floor(Math.random() * 6) * 3_600_000);
    const finalStep = s.path[s.path.length - 1];
    const finalStatus: ComplaintStatus = finalStep ? finalStep[0] : 'PENDING';
    const lastChange = finalStep ? new Date(createdAt.getTime() + finalStep[1] * DAY) : createdAt;
    const rejection = s.path.find(([status]) => status === 'REJECTED');

    const row: ComplaintInsert = {
      title: s.title,
      description: s.description,
      category: s.category,
      priority: s.priority,
      status: finalStatus,
      latitude: s.latitude,
      longitude: s.longitude,
      address: s.address,
      user_id: ids[s.owner],
      admin_note: s.adminNote ?? (rejection ? rejection[2] : null),
      resolved_at: finalStatus === 'RESOLVED' ? lastChange.toISOString() : null,
      created_at: createdAt.toISOString(),
      updated_at: lastChange.toISOString(),
    };
    const complaint = await db(supabaseAdmin.from('complaints').insert(row).select('id').single(), 'Insert sample complaint');

    // Timeline: submission + every admin transition.
    const logs: StatusLogInsert[] = [
      {
        complaint_id: complaint.id,
        from_status: null,
        to_status: 'PENDING',
        note: 'Complaint submitted',
        changed_by: ids[s.owner],
        created_at: createdAt.toISOString(),
      },
    ];
    let previous: ComplaintStatus = 'PENDING';
    for (const [status, afterDays, note] of s.path) {
      logs.push({
        complaint_id: complaint.id,
        from_status: previous,
        to_status: status,
        note,
        changed_by: ids.admin,
        created_at: new Date(createdAt.getTime() + afterDays * DAY).toISOString(),
      });
      previous = status;
    }
    await db(supabaseAdmin.from('status_logs').insert(logs), 'Insert sample timeline');
    inserted++;
  }
  console.log(`  + ${inserted} sample complaints with status timelines`);
}

async function main() {
  console.log(`\n🌱 Seeding City Problem Reporter (${env.NODE_ENV})${RESET ? ' — RESET mode' : ''}\n`);

  console.log('Storage buckets');
  await ensureBuckets();
  console.log('  ✓ complaints / avatars buckets checked');

  console.log('Users');
  const ids = {} as Record<SeedUser['key'], string>;
  for (const u of USERS) ids[u.key] = await upsertUser(u);

  console.log('Complaints');
  await seedComplaints(ids);

  console.log('\n✅ Done. Log in with:');
  console.log(`   Admin   → ${env.SEED_ADMIN_EMAIL} / ${env.SEED_ADMIN_PASSWORD}`);
  console.log('   Citizen → citizen@city.com / Citizen@1234\n');
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error('\n❌ Seed failed:', err instanceof Error ? err.message : err);
    console.error('   Did you run supabase/schema.sql in the Supabase SQL editor and fill in .env?\n');
    process.exit(1);
  });
