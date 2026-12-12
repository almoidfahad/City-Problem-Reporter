/* Builds docs/assignment/City-Problem-Reporter-Assignment.html (20 fixed A4 pages). */
const fs = require('fs');
const path = require('path');
const hljs = require('highlight.js');

const REPO = '/home/user/City-Problem-Reporter';
const OUT_DIR = path.join(REPO, 'docs/assignment');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ─── Code excerpts (real line ranges from the repository) ────────────────────
function excerpt(file, startMarker, count, offset = 0) {
  const lines = fs.readFileSync(path.join(REPO, file), 'utf8').split('\n');
  const idx = lines.findIndex((l) => l.includes(startMarker));
  if (idx < 0) throw new Error(`marker not found: ${file} :: ${startMarker}`);
  const start = idx + offset;
  return { file, start: start + 1, code: lines.slice(start, start + count).join('\n') };
}

/** Split highlighted HTML into lines, re-opening spans that cross newlines. */
function splitHighlighted(html) {
  const out = [];
  const stack = [];
  let cur = '';
  const re = /(<span[^>]*>)|(<\/span>)|(\n)|([^<\n]+)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[1]) { stack.push(m[1]); cur += m[1]; }
    else if (m[2]) { stack.pop(); cur += m[2]; }
    else if (m[3]) { cur += '</span>'.repeat(stack.length); out.push(cur); cur = stack.join(''); }
    else cur += m[4];
  }
  out.push(cur);
  return out;
}

const CTRL = /<span class="hljs-keyword">(import|export|from|return|if|else|await|try|catch|throw|for|while|default|new)<\/span>/g;
const LANG = {
  ts: { hl: 'typescript', badge: 'TS', badgeColor: '#3178c6', name: 'TypeScript' },
  js: { hl: 'javascript', badge: 'JS', badgeColor: '#cbcb41', name: 'JavaScript' },
  sql: { hl: 'sql', badge: 'SQL', badgeColor: '#e38c00', name: 'SQL' },
};

let figCounter = 0;
function vsc(ex, lang, caption) {
  figCounter += 1;
  const L = LANG[lang];
  let html = hljs.highlight(ex.code, { language: L.hl, ignoreIllegals: true }).value;
  html = html.replace(CTRL, '<span class="hljs-keyword kw-ctrl">$1</span>');
  const lines = splitHighlighted(html);
  const parts = ex.file.split('/');
  const fname = parts[parts.length - 1];
  const crumbs = parts.slice(0, -1).map((p) => `<span>${esc(p)}</span><i>›</i>`).join('');
  const rows = lines
    .map((l, i) => `<div class="ln"><span class="no">${ex.start + i}</span><span class="cd">${l || ' '}</span></div>`)
    .join('');
  const endLine = ex.start + lines.length - 1;
  return `
<figure class="vsc-fig" id="code-${figCounter}">
<div class="vsc">
  <div class="vsc-titlebar">
    <svg class="vsc-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="#0098ff" d="M17.6 2.1 9.4 9.6 4.5 5.9 2.5 6.9v10.2l2 1 4.9-3.7 8.2 7.5 3.9-1.9V4zM4.6 14.8V9.2L7.5 12zm13 1.6L12 12l5.6-4.4z"/></svg>
    <span class="vsc-menu">File&nbsp;&nbsp;Edit&nbsp;&nbsp;Selection&nbsp;&nbsp;View&nbsp;&nbsp;Go&nbsp;&nbsp;Run&nbsp;&nbsp;Terminal&nbsp;&nbsp;Help</span>
    <span class="vsc-title">${esc(fname)} — City-Problem-Reporter — Visual Studio Code</span>
    <span class="vsc-win"><b>&#x2013;</b><b>&#x25A1;</b><b>&#x2715;</b></span>
  </div>
  <div class="vsc-tabs"><div class="vsc-tab"><span class="badge" style="color:${L.badgeColor}">${L.badge}</span>${esc(fname)}<span class="x">&#x2715;</span></div></div>
  <div class="vsc-crumbs">${crumbs}<span class="badge" style="color:${L.badgeColor}">${L.badge}</span><span>${esc(fname)}</span></div>
  <div class="vsc-code">${rows}</div>
  <div class="vsc-status"><span>&#x2387; main</span><span>&#x2297; 0&nbsp; &#x26A0; 0</span><span class="sp"></span><span>Ln ${ex.start}–${endLine}</span><span>Spaces: 2</span><span>UTF-8</span><span>LF</span><span>${L.name}</span></div>
</div>
<figcaption><b>Code ${figCounter}:</b> ${caption} <span class="src">(${esc(ex.file)}, lines ${ex.start}–${endLine})</span></figcaption>
</figure>`;
}

// ─── Snippets ────────────────────────────────────────────────────────────────
const S = {
  supabase: excerpt('src/config/supabase.ts', "import { createClient", 20),
  loadUser: excerpt('src/middlewares/auth.middleware.ts', 'export async function loadUser', 23),
  role: excerpt('src/middlewares/role.middleware.ts', 'export function requireRole', 11),
  ctrl: excerpt('src/controllers/complaint.controller.ts', '/** POST /api/complaints', 6),
  svc: excerpt('src/services/complaint.service.ts', '// 1) compress + upload the photo first', 31),
  storage: excerpt('src/services/storage.service.ts', '/** Re-encode an image buffer to WebP', 32),
  sql: excerpt('supabase/schema.sql', 'CREATE TABLE IF NOT EXISTS complaints', 17),
  prompt: excerpt('src/services/chat.prompt.ts', 'export const SYSTEM_PROMPT', 8),
  tools: excerpt('src/services/chat.prompt.ts', "name: 'create_complaint'", 17),
  geo: excerpt('src/public/js/report.js', "detectBtn.addEventListener('click'", 12),
};

// ─── Screenshot figures ──────────────────────────────────────────────────────
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const bn = (s) => String(s).replace(/\d/g, (d) => BN_DIGITS[d]);
const SHOTS = [
  ['01-homepage', 'হোমপেজ', 'Homepage', 'Bilingual hero section with the “Report a problem” and “Check status” buttons, an animated map preview and the live statistics bar (10 total, 3 resolved, 3 in progress, 3 pending) loaded from <code>/api/complaints/stats</code>.'],
  ['02-register', 'রেজিস্ট্রেশন পেজ', 'Register Page', 'Citizen sign-up form with name, e-mail, optional mobile number and password; fields are validated inline (green ticks) before the request reaches the Zod schema on the server.'],
  ['03-login', 'লগইন পেজ', 'Login Page', 'Secure login form protected by a CSRF token and rate limiting (10 attempts / 15 min); citizens are redirected to their dashboard and administrators to the admin panel.'],
  ['04-report-form', 'অভিযোগ জমা দেওয়ার ফর্ম', 'Report Complaint Form', 'Four-step complaint form: title, category cards and description on the left, and the live Leaflet map on the right where the GPS button has dropped a pin at Mirpur 10.'],
  ['05-my-complaints', 'আমার অভিযোগসমূহ', 'My Complaints', 'Card grid of the citizen’s own complaints with photo thumbnails, status badges, search, status/category filters, sorting and an edit link while a complaint is still pending.'],
  ['06-complaint-detail', 'অভিযোগের বিস্তারিত ও টাইমলাইন', 'Complaint Detail & Status Timeline', 'Lower part of a complaint page: description, location map with coordinates, the details panel with the tracking ID, and the status history (Pending → In Progress → Resolved) built from <code>status_logs</code>.'],
  ['07-public-map', 'পাবলিক মানচিত্র', 'Public Map View', 'City-wide Leaflet map of central Dhaka in which every complaint is a marker coloured by status, with a legend and status/category filters.'],
  ['08-admin-dashboard', 'অ্যাডমিন ড্যাশবোর্ড', 'Admin Dashboard', 'Administrative overview with five KPI cards (30-day trend), a Chart.js line chart of submitted vs. resolved complaints per month and a status doughnut chart.'],
  ['09-admin-manage', 'অভিযোগ ব্যবস্থাপনা টেবিল', 'Admin Complaint Management', 'Searchable complaint table with status, category, priority and date filters, sortable columns, row selection for bulk status updates and CSV export.'],
  ['10-ai-chatbot', 'এআই চ্যাটবট কথোপকথন', 'AI Chatbot Conversation', '“নগর সহায়ক” collected a pothole report in Bengali, used the shared GPS location and produced a summary card with “নিশ্চিত করে জমা দিন” (Confirm &amp; Submit) and Edit buttons.'],
  ['11-track', 'আইডি দিয়ে অভিযোগ ট্র্যাক', 'Track Complaint by ID (Guest)', 'Guest tracking page: entering a complaint ID shows the current status (In Progress), the photo, address, submission date and the latest city-office update without logging in.'],
  ['12-dark-mode', 'ডার্ক মোড', 'Dark Mode Example', 'Citizen dashboard in dark mode, which follows the operating-system preference and can be switched with the sun/moon toggle in the top bar; the choice is remembered.'],
];
function fig(i, wide = false) {
  const [file, bnCap, enCap, desc] = SHOTS[i];
  const n = i + 1;
  return `
<figure class="shot${wide ? ' wide' : ''}">
  <img class="shot-img" src="images/screenshots/${file}.png" alt="Figure 4.${n}: ${enCap}">
  <figcaption><b>চিত্র ${bn(`4.${n}`)}: ${bnCap}</b> — <b>Figure 4.${n}:</b> ${enCap}</figcaption>
  <p class="shot-desc">${desc}</p>
</figure>`;
}
const row = (...ids) => `<div class="shots">${ids.map((i) => fig(i)).join('')}</div>`;

// ─── Page content ────────────────────────────────────────────────────────────
const P = (s) => `<span class="ph">${s}</span>`;
const pages = [];

// Page 1 — Cover
pages.push({ cover: true, html: `
<div class="cover">
  <div class="logo-box">
    <span class="logo-ph">University<br>Logo</span>
    <img src="images/uu-logo.png" alt="Uttara University logo" onerror="this.remove()">
  </div>
  <div class="uni">Uttara University</div>
  <div class="dept">${P('[Department Name]')}</div>
  <div class="rule"></div>
  <div class="kicker">A Project Assignment on</div>
  <h1 class="cover-title">City Problem Reporter</h1>
  <div class="cover-sub">A Civic Complaint Management Web Application</div>
  <div class="cover-bn">নাগরিক অভিযোগ ব্যবস্থাপনা ওয়েব অ্যাপ্লিকেশন</div>
  <table class="info">
    <tr><th>Course Title</th><td>${P('[Course Title]')}</td></tr>
    <tr><th>Course Code</th><td>${P('[Course Code]')}</td></tr>
    <tr><th>Submitted To</th><td>${P('[Instructor Name]')}<br><span class="muted">${P('[Designation]')}, ${P('[Department Name]')}, Uttara University</span></td></tr>
  </table>
  <div class="sub-by">Submitted By</div>
  <table class="grid members">
    <thead><tr><th style="width:9%">SL</th><th>Name</th><th style="width:24%">Student ID</th><th style="width:26%">Contribution</th></tr></thead>
    <tbody>
      <tr><td>1</td><td>${P('[Member 1 Name]')}</td><td>${P('[ID]')}</td><td>${P('[Role]')}</td></tr>
      <tr><td>2</td><td>${P('[Member 2 Name]')}</td><td>${P('[ID]')}</td><td>${P('[Role]')}</td></tr>
      <tr><td>3</td><td>${P('[Member 3 Name]')}</td><td>${P('[ID]')}</td><td>${P('[Role]')}</td></tr>
      <tr><td>4</td><td>${P('[Member 4 Name]')}</td><td>${P('[ID]')}</td><td>${P('[Role]')}</td></tr>
    </tbody>
  </table>
  <div class="date">Date of Submission: ${P('[Date]')}</div>
</div>` });

// Page 2 — TOC (filled in after all pages are known)
pages.push({ toc: true, html: '' });

// Page 3 — Declaration & Acknowledgement
pages.push({ html: `
<h1 class="sec" data-toc="Declaration">Declaration</h1>
<p>We hereby declare that this project, entitled <b>“City Problem Reporter: A Civic Complaint Management Web Application”</b>, is our original work and has been carried out by the members of our group as part of the course ${P('[Course Title]')} (${P('[Course Code]')}) at the ${P('[Department Name]')}, Uttara University. The analysis, design, implementation and documentation presented in this report were completed by us under the guidance of our course instructor. To the best of our knowledge, this work has not been submitted, in whole or in part, for any other course, degree or diploma at this or any other institution. All external libraries, frameworks, services and reference materials used in the project have been duly acknowledged in this document.</p>
<p class="bn">আমরা এই মর্মে ঘোষণা করছি যে, “City Problem Reporter” প্রকল্পটি আমাদের দলের নিজস্ব ও মৌলিক কাজ। এই প্রতিবেদনে উপস্থাপিত বিশ্লেষণ, নকশা, কোড এবং ডকুমেন্টেশন আমরা কোর্স শিক্ষকের তত্ত্বাবধানে সম্পন্ন করেছি এবং এটি অন্য কোনো কোর্স বা প্রতিষ্ঠানে জমা দেওয়া হয়নি।</p>
<div class="sign-grid">
  <div class="sign"><div class="line"></div><b>${P('[Member 1 Name]')}</b><span>ID: ${P('[ID]')}</span></div>
  <div class="sign"><div class="line"></div><b>${P('[Member 2 Name]')}</b><span>ID: ${P('[ID]')}</span></div>
  <div class="sign"><div class="line"></div><b>${P('[Member 3 Name]')}</b><span>ID: ${P('[ID]')}</span></div>
  <div class="sign"><div class="line"></div><b>${P('[Member 4 Name]')}</b><span>ID: ${P('[ID]')}</span></div>
</div>
<h2 data-toc="Acknowledgement">Acknowledgement</h2>
<p>First of all, we express our gratitude to the Almighty for giving us the ability and patience to complete this project. We are sincerely grateful to our honourable course instructor, ${P('[Instructor Name]')}, for the valuable guidance, constructive feedback and continuous encouragement provided throughout the semester. We also thank the ${P('[Department Name]')} of Uttara University for providing the academic environment and resources that made this work possible. Finally, we acknowledge the open-source community behind Node.js, Express, Supabase, Leaflet, OpenStreetMap and the many other tools on which this application is built.</p>
<div class="approval">
  <div><div class="line"></div><b>Course Instructor</b><span>${P('[Instructor Name]')}</span></div>
  <div><div class="line"></div><b>Date</b><span>${P('[Date]')}</span></div>
</div>` });

// Page 4 — Section 1 (part 1)
pages.push({ html: `
<h1 class="sec" id="s1" data-toc="1. Summary of the Project">1. Summary of the Project</h1>
<h2 data-toc="1.1 Project Overview">1.1 Project Overview</h2>
<p><b>City Problem Reporter</b> is a full-stack web application that connects citizens with the authorities responsible for city maintenance. Citizens can report everyday civic problems, such as potholes, uncollected garbage, waterlogging, broken streetlights and sewage overflow, by submitting a short description, a photograph and the exact GPS location of the problem. Every complaint gets a unique tracking ID and follows a transparent workflow (<i>Pending → In Progress → Resolved / Rejected</i>) that the citizen and the public can follow in real time.</p>
<p>The system is built with Node.js, Express and TypeScript on the server, Supabase (PostgreSQL and Storage) as the data layer, and server-rendered EJS templates styled with Tailwind CSS on the client. It also provides an AI-powered assistant named <b>“নগর সহায়ক” (Nagar Sahayak)</b>, which collects complaint details through a natural Bengali or English conversation and prepares a complaint for the citizen to confirm.</p>
<p class="bn">সহজ ভাষায়, City Problem Reporter হলো এমন একটি প্ল্যাটফর্ম যেখানে নাগরিকরা ছবি ও লোকেশনসহ শহরের সমস্যা রিপোর্ট করতে পারেন এবং কর্তৃপক্ষ সেই অভিযোগগুলো এক জায়গা থেকে পরিচালনা, অগ্রাধিকার নির্ধারণ ও সমাধান করতে পারে।</p>
<h2 data-toc="1.2 Problem Statement">1.2 Problem Statement</h2>
<p>In rapidly growing cities such as Dhaka, civic problems are usually reported through phone calls, personal visits or social media posts. These channels are slow and opaque: complaints get lost, locations are vague, there is no photographic evidence and citizens rarely learn whether action was taken. Authorities, on the other hand, lack a consolidated view of where problems are concentrated, which makes planning and prioritisation difficult.</p>
<h2 data-toc="1.3 Solution Approach">1.3 Solution Approach</h2>
<p>Our solution digitises the complete life-cycle of a civic complaint. Each report is stored as structured data (category, description, coordinates, address and photo), compressed images are kept in cloud storage, and every status change is written to an audit log that powers a public timeline. Administrators work from a role-protected dashboard with charts, filters and bulk actions, while the public map and tracking page make the whole process transparent and accountable.</p>` });

// Page 5 — Section 1 (part 2)
pages.push({ html: `
<h2 data-toc="1.4 Objectives">1.4 Objectives</h2>
<ul class="tight">
  <li>To let citizens report civic problems easily with a photo and an accurate GPS location.</li>
  <li>To give every complaint a trackable status and a public, transparent timeline.</li>
  <li>To equip administrators with a dashboard to filter, prioritise, update and export complaints.</li>
  <li>To visualise problem hotspots on an interactive map for better planning.</li>
  <li>To simplify reporting through an AI chatbot that understands Bengali and English.</li>
  <li>To apply standard security: hashed passwords, JWT sessions, CSRF protection, rate limiting.</li>
</ul>
<h2 data-toc="1.5 Key Features">1.5 Key Features</h2>
<div class="cards">
  <div class="card"><h4>Citizen</h4><ul><li>Registration, login and profile with avatar</li><li>Complaint with photo + GPS / map picker</li><li>“My Complaints” list with status tracking</li><li>Edit or delete while a complaint is pending</li></ul></div>
  <div class="card"><h4>Administrator</h4><ul><li>Dashboard with KPI cards and charts</li><li>Status, priority and admin-note management</li><li>User management (role change, ban)</li><li>Activity logs and CSV export</li></ul></div>
  <div class="card"><h4>Public / Guest</h4><ul><li>Homepage with live statistics</li><li>Live colour-coded complaint map</li><li>Browse complaints and track by ID</li><li>Bengali / English interface, dark mode</li></ul></div>
  <div class="card"><h4>AI Chatbot (নগর সহায়ক)</h4><ul><li>Conversational complaint creation</li><li>Auto category, GPS or address lookup</li><li>Summary card with Confirm / Edit</li><li>Streaming replies (Server-Sent Events)</li></ul></div>
</div>
<h2 data-toc="1.6 Target Users">1.6 Target Users</h2>
<table class="grid small">
  <thead><tr><th style="width:22%">User Group</th><th style="width:30%">Role in the System</th><th>Primary Needs</th></tr></thead>
  <tbody>
    <tr><td>Citizens</td><td>Report and follow complaints</td><td>Fast reporting, status updates, mobile use</td></tr>
    <tr><td>City Administrators</td><td>Review, prioritise and resolve</td><td>Central data, filters, charts, bulk actions</td></tr>
    <tr><td>Public / Guests</td><td>Observe and track</td><td>Transparency via public map and tracking</td></tr>
    <tr><td>Researchers</td><td>Analyse trends</td><td>Category statistics and CSV data</td></tr>
  </tbody>
</table>
<h2 data-toc="1.7 Expected Impact and Use Cases">1.7 Expected Impact and Use Case Description</h2>
<p><b>Impact:</b> faster response, photo evidence for every report, data-driven prioritisation and greater public trust. <b>Use cases:</b> the <i>Citizen</i> actor can <i>Register/Login</i>, <i>Submit Complaint</i> (which <i>includes</i> Pick Location and optionally <i>extends</i> to Upload Photo), <i>Chat with Assistant</i>, <i>View My Complaints</i> and <i>Update Profile</i>. The <i>Administrator</i> actor can <i>View Dashboard</i>, <i>Update Status/Priority</i>, <i>Manage Users</i>, <i>View Logs</i> and <i>Export CSV</i>. The <i>Guest</i> actor can <i>View Map</i>, <i>Browse Complaints</i> and <i>Track by ID</i>.</p>` });

// Page 6 — Section 2 (stack)
pages.push({ html: `
<h1 class="sec" id="s2" data-toc="2. Required Technologies">2. Required Technologies</h1>
<h2 data-toc="2.1 Technology Stack">2.1 Technology Stack</h2>
<table class="grid small">
  <caption>Table 2.1: Technologies used in the project, grouped by layer</caption>
  <thead><tr><th style="width:15%">Layer</th><th style="width:27%">Technology</th><th>Purpose in the Project</th></tr></thead>
  <tbody>
    <tr><td rowspan="5">Frontend</td><td>EJS + express-ejs-layouts</td><td>Server-side rendered pages, shared layouts and partials</td></tr>
    <tr><td>Tailwind CSS</td><td>Utility-first responsive styling, dark mode</td></tr>
    <tr><td>Vanilla JavaScript</td><td>Forms, toasts, chat widget and interactivity without a framework</td></tr>
    <tr><td>Leaflet + OpenStreetMap</td><td>Interactive maps, location picker and public complaint map</td></tr>
    <tr><td>Chart.js</td><td>Category, status and trend charts on the admin dashboard</td></tr>
    <tr><td rowspan="3">Backend</td><td>Node.js</td><td>JavaScript runtime for the server</td></tr>
    <tr><td>Express.js 5</td><td>Routing, middleware pipeline and REST API</td></tr>
    <tr><td>TypeScript (strict)</td><td>Static typing for safer, self-documenting code</td></tr>
    <tr><td>Database</td><td>Supabase (PostgreSQL)</td><td>Relational data: users, complaints, logs, chat sessions</td></tr>
    <tr><td>Storage</td><td>Supabase Storage</td><td>Public buckets for compressed complaint photos and avatars</td></tr>
    <tr><td>Auth &amp; Security</td><td>JWT + bcrypt, helmet, CSRF, express-rate-limit</td><td>Access/refresh tokens, password hashing (12 rounds), secure headers, abuse prevention</td></tr>
    <tr><td>AI</td><td>OpenAI GPT-4o mini (OpenAI SDK)</td><td>Chatbot with tool calling; Google Gemini supported as a free alternative</td></tr>
    <tr><td rowspan="2">Dev Tools &amp; Utilities</td><td>nodemon, ts-node, ESLint</td><td>Auto-reload in development, running TypeScript scripts, linting</td></tr>
    <tr><td>Zod, sharp, multer, dotenv, morgan, winston</td><td>Validation, image compression, uploads, configuration, request and app logging</td></tr>
    <tr><td>Deployment</td><td>Vercel + GitHub</td><td>Serverless hosting with automatic deployment from the main branch</td></tr>
  </tbody>
</table>
<h2 data-toc="2.2 Justification of Technology Choices">2.2 Justification of Technology Choices</h2>
<ul class="tight">
  <li><b>Node.js &amp; Express:</b> a single language (JavaScript/TypeScript) across client and server, a huge package ecosystem and a lightweight, well-understood middleware model.</li>
  <li><b>TypeScript:</b> catches type errors at compile time; generated database types make every Supabase query type-checked.</li>
  <li><b>Supabase:</b> a managed PostgreSQL database with built-in object storage, generous free tier and no server administration.</li>
  <li><b>EJS + Tailwind CSS:</b> server-rendered HTML loads fast on low-end phones and is search-engine friendly; Tailwind gives a consistent design system.</li>
</ul>` });

// Page 7 — Section 2 (justification cont., architecture, API)
pages.push({ html: `
<ul class="tight">
  <li><b>JWT + bcrypt:</b> short-lived access tokens (15 min) and rotating refresh tokens (7 days) in httpOnly cookies; bcrypt makes stolen hashes expensive to crack.</li>
  <li><b>Leaflet + OpenStreetMap:</b> free, open-source maps with good coverage of Bangladesh.</li>
  <li><b>OpenAI SDK:</b> streaming and tool calling let the chatbot fill a structured complaint draft.</li>
</ul>
<h2 data-toc="2.3 System Architecture">2.3 System Architecture</h2>
<p>The system uses a layered <b>MVC-style architecture</b>: <i>routes</i> map URLs to <i>controllers</i>, controllers validate input with Zod and delegate to <i>services</i>, and services talk to Supabase, the AI provider and the geocoding service. Only the server holds secret keys; the browser communicates exclusively with the Express server.</p>
<div class="arch">
  <div class="arch-row">
    <div class="node client"><b>Client Browser</b><span>EJS · Tailwind CSS · Vanilla JS</span><span>Leaflet · Chart.js</span></div>
    <div class="link"><span>HTTPS request</span><i class="ar r"></i><i class="ar l"></i><span>HTML · JSON · SSE</span></div>
    <div class="node server"><b>Express Server (TypeScript)</b><span>Routes → Controllers → Services</span><span>Middlewares: auth · CSRF · rate limit</span></div>
  </div>
  <div class="arch-down"><span>service_role key&nbsp;↓</span><span>↓&nbsp;API key (server only)</span></div>
  <div class="arch-row bottom">
    <div class="node db"><b>Supabase</b><span>PostgreSQL + Storage</span></div>
    <div class="node ai"><b>OpenAI API</b><span>GPT-4o mini / Gemini</span></div>
  </div>
</div>
<p class="fig-cap">Figure 2.1: High-level system architecture</p>
<h2 data-toc="2.4 API Endpoint Summary">2.4 API Endpoint Summary</h2>
<table class="grid small api">
  <caption>Table 2.2: Main REST API endpoints (all responses use the shape { success, message, data?, errors? })</caption>
  <thead><tr><th style="width:11%">Method</th><th style="width:36%">Route</th><th>Purpose</th></tr></thead>
  <tbody>
    <tr><td>POST</td><td>/api/auth/register · /login · /logout · /refresh</td><td>Account, sign in/out, token rotation</td></tr>
    <tr><td>GET · PATCH</td><td>/api/auth/me · /api/auth/profile</td><td>Current user; update profile and avatar</td></tr>
    <tr><td>GET</td><td>/api/complaints · /my · /map · /stats</td><td>List, own list, map points, public statistics</td></tr>
    <tr><td>POST</td><td>/api/complaints</td><td>Create complaint (multipart with photo)</td></tr>
    <tr><td>GET · PATCH · DELETE</td><td>/api/complaints/:id</td><td>Detail with timeline; owner edits/deletes while pending</td></tr>
    <tr><td>GET</td><td>/api/geocode/reverse · /search</td><td>Coordinates → address, place search</td></tr>
    <tr><td>GET · PATCH</td><td>/api/admin/complaints[/:id|/bulk]</td><td>Admin list, status/priority update, bulk update</td></tr>
    <tr><td>GET · PATCH</td><td>/api/admin/users · /:id/role · /:id/ban</td><td>User list, role change, ban/unban</td></tr>
    <tr><td>GET</td><td>/api/admin/stats · /logs · /export/csv</td><td>Dashboard data, audit log, CSV export</td></tr>
    <tr><td>POST · GET</td><td>/api/chat/start · /message · /upload · /confirm · /history/:id</td><td>AI chatbot session, streamed reply, photo, confirmation</td></tr>
  </tbody>
</table>` });

// Page 8 — Section 2 (schema + folder tree)
const tbl = (name, cols) => `<table class="grid schema"><caption>${name}</caption><tbody>${cols.map(([c, t]) => `<tr><td>${c}</td><td>${t}</td></tr>`).join('')}</tbody></table>`;
pages.push({ html: `
<h2 data-toc="2.5 Database Schema">2.5 Database Schema</h2>
<p>The PostgreSQL schema uses UUID primary keys, enumerated types for role, category, status and priority, foreign keys with cascading rules, and check constraints on coordinates. The five core tables are shown below (PK = primary key, FK = foreign key).</p>
<div class="schema-grid">
  <div>
    ${tbl('users', [['id', 'UUID, PK'], ['name', 'TEXT, not null'], ['email', 'TEXT, unique'], ['password', 'TEXT (bcrypt hash)'], ['phone', 'TEXT'], ['role', 'user_role (CITIZEN / ADMIN)'], ['avatar_url', 'TEXT'], ['is_banned', 'BOOLEAN'], ['created_at / updated_at', 'TIMESTAMPTZ']])}
    ${tbl('chat_sessions', [['id', 'UUID, PK'], ['user_id', 'UUID, FK → users (nullable)'], ['state', 'JSONB (draft, location, photo)'], ['complaint_id', 'UUID, FK → complaints'], ['created_at / updated_at', 'TIMESTAMPTZ']])}
    ${tbl('chat_messages', [['id', 'UUID, PK'], ['session_id', 'UUID, FK → chat_sessions'], ['role', 'user / assistant / system / tool'], ['content', 'TEXT'], ['tool_calls / meta', 'JSONB'], ['created_at', 'TIMESTAMPTZ']])}
  </div>
  <div>
    ${tbl('complaints', [['id', 'UUID, PK'], ['title', 'TEXT, not null'], ['description', 'TEXT, not null'], ['category', 'enum: 6 categories*'], ['status', 'enum: 4 states*'], ['priority', 'enum: LOW / MEDIUM / HIGH'], ['image_url', 'TEXT (Storage URL)'], ['latitude', 'DOUBLE PRECISION, checked'], ['longitude', 'DOUBLE PRECISION, checked'], ['address', 'TEXT'], ['admin_note', 'TEXT'], ['user_id', 'UUID, FK → users'], ['created_at / updated_at', 'TIMESTAMPTZ'], ['resolved_at', 'TIMESTAMPTZ']])}
    ${tbl('status_logs', [['id', 'UUID, PK'], ['complaint_id', 'UUID, FK → complaints'], ['from_status', 'complaint_status'], ['to_status', 'complaint_status'], ['note', 'TEXT'], ['changed_by', 'UUID, FK → users'], ['created_at', 'TIMESTAMPTZ']])}
  </div>
</div>
<p class="note-sm">* Categories: POTHOLE, GARBAGE, WATERLOGGING, STREETLIGHT, SEWAGE, OTHER. States: PENDING, IN_PROGRESS, RESOLVED, REJECTED. Two supporting tables, <code>refresh_tokens</code> (rotating session records) and <code>admin_logs</code> (audit trail of administrator actions), complete the schema.</p>
<h2 data-toc="2.6 Folder Structure">2.6 Folder Structure</h2>
<div class="tree-wrap">
<pre class="tree">City-Problem-Reporter/
├── api/index.js          # Vercel entry
├── supabase/schema.sql   # DB schema
├── docs/                 # setup guide
├── src/
│   ├── app.ts            # Express app
│   ├── server.ts         # HTTP server
│   ├── config/           # env, db, ai client
│   ├── routes/           # 6 route modules
│   ├── controllers/      # request handlers
│   ├── services/         # business logic
│   └── middlewares/      # auth, role, csrf…</pre>
<pre class="tree">src/ (continued)
├── validators/       # Zod schemas
├── utils/            # jwt, logger, csv…
├── i18n/             # bn.ts, en.ts
├── types/            # DB types
├── scripts/seed.ts   # demo data
├── views/            # EJS templates
│   ├── layouts/  partials/
│   ├── complaints/  citizen/
│   └── admin/  auth/
└── public/           # css, js, images
package.json · tsconfig.json · vercel.json</pre>
</div>` });

// Page 9 — Section 3 intro + 3.1
pages.push({ html: `
<h1 class="sec" id="s3" data-toc="3. Source Code">3. Source Code</h1>
<p>The complete application contains roughly 13,600 lines of TypeScript, JavaScript, EJS and CSS. Full source code is submitted separately; below are the most important excerpts. Each excerpt is captured from <b>Visual Studio Code</b> (Dark+ theme) and shows the original file name, folder path and real line numbers, so that the reader can locate it in the submitted project.</p>
<div class="callout">
  <b>Note:</b> The full source code is submitted as a separate <b>.zip file</b> (<code>City-Problem-Reporter.zip</code>). It is also available in the GitHub repository <code>almoidfahad/City-Problem-Reporter</code>, and the running application is deployed at <code>https://city-problem-reporter.vercel.app</code>.
  <div class="bn">সম্পূর্ণ সোর্স কোড আলাদা .zip ফাইল হিসেবে জমা দেওয়া হয়েছে; এখানে শুধু গুরুত্বপূর্ণ অংশগুলো দেখানো হলো।</div>
</div>
<h2 data-toc="3.1 Supabase Client Setup">3.1 Supabase Client Setup</h2>
<p>A single, typed Supabase client is created once and shared by all services. It uses the <i>service-role</i> key, which therefore lives only on the server and is never sent to the browser.</p>
${vsc(S.supabase, 'ts', 'Singleton Supabase admin client')}` });

// Page 10 — 3.2
pages.push({ html: `
<h2 data-toc="3.2 Authentication Middleware">3.2 Authentication Middleware</h2>
<p>The <code>loadUser</code> middleware runs on every request. It verifies the JWT from the <code>Authorization</code> header or an httpOnly cookie, loads the user from the database (so bans apply immediately) and refreshes an expired session.</p>
${vsc(S.loadUser, 'ts', 'JWT verification and session loading')}
<p>Role-based access control is a small middleware factory; a citizen calling any admin endpoint receives HTTP 403.</p>
${vsc(S.role, 'ts', 'Role-based authorisation guard')}` });

// Page 11 — 3.3
pages.push({ html: `
<h2 data-toc="3.3 Complaint Creation Controller">3.3 Complaint Creation Controller</h2>
<p>The route <code>POST /api/complaints</code> chains <code>requireAuth → uploadComplaintImage (multer) → validate(Zod) → controller</code>. The controller stays thin and delegates to the service layer.</p>
${vsc(S.ctrl, 'ts', 'Thin controller for complaint creation')}
<p>The service uploads the photo first, reverse-geocodes the address if missing, inserts the row and rolls the upload back if the insert fails.</p>
${vsc(S.svc, 'ts', 'Complaint creation service with image upload and rollback')}` });

// Page 12 — 3.4
pages.push({ html: `
<h2 data-toc="3.4 Storage Service (Compression &amp; Upload)">3.4 Storage Service (Image Compression &amp; Upload)</h2>
<p>Uploaded images arrive as in-memory buffers (multer memory storage, 5 MB limit, JPG/PNG/WEBP only). The storage service re-encodes every image to WebP with <b>sharp</b>, which also verifies that the file is a real image and strips EXIF metadata (including the GPS position of the camera), and then uploads it to a Supabase Storage bucket under a random UUID file name.</p>
${vsc(S.storage, 'ts', 'Image compression with sharp and upload to Supabase Storage')}
<p class="bn">ছবিগুলো ডিস্কে সংরক্ষণ না করে সরাসরি মেমরি থেকে WebP ফরম্যাটে রূপান্তর করে আপলোড করা হয়; এতে ফাইলের আকার সাধারণত ৭০–৯০% কমে যায় এবং পেজ দ্রুত লোড হয়।</p>` });

// Page 13 — 3.5 + 3.6a
pages.push({ html: `
<h2 data-toc="3.5 Complaint Model (SQL Schema)">3.5 Complaint Model (SQL Schema)</h2>
<p>The complaint model is defined directly in SQL. Enumerated types restrict category, status and priority to valid values, check constraints validate coordinates and the foreign key removes a user's complaints if the account is deleted.</p>
${vsc(S.sql, 'sql', 'The complaints table definition')}
<h2 data-toc="3.6 Chatbot System Prompt &amp; Tool Definition">3.6 Chatbot System Prompt and Tool Definition</h2>
<p>The behaviour of “নগর সহায়ক” is controlled by a system prompt that fixes the language, tone and the information to collect.</p>
${vsc(S.prompt, 'ts', 'System prompt of the AI assistant (beginning)')}` });

// Page 14 — 3.6b + 3.7
pages.push({ html: `
<p>The model calls the <code>create_complaint</code> tool with a structured draft; the server validates it and saves it only after the user presses <i>Confirm &amp; Submit</i>.</p>
${vsc(S.tools, 'ts', 'Tool (function) definition used by the chatbot')}
<h2 data-toc="3.7 Frontend Map &amp; Geolocation">3.7 Frontend Form with Map and Geolocation</h2>
<p>On the report form, the “Use my location” button reads the browser Geolocation API, moves the Leaflet marker and reverse-geocodes the address.</p>
${vsc(S.geo, 'js', 'Browser geolocation on the complaint form')}` });

// Page 15 — Section 4 intro + 4.1 (wide) + 4.2–4.3
pages.push({ html: `
<h1 class="sec" id="s4" data-toc="4. Output Screenshots">4. Output Screenshots</h1>
<p class="lead-sm">The figures below are real captures of the running application in Google Chrome (1280 × 800 viewport) using the seeded demo data. <span class="bn-in">চিত্র ৪.১–৪.১২ পাবলিক পেজ, নাগরিকের কাজের ধাপ, অ্যাডমিন প্যানেল ও এআই চ্যাটবট দেখায়।</span></p>
${fig(0, true)}
${row(1, 2)}` });

// Page 16 — 4.4–4.9
pages.push({ html: `${row(3, 4)}${row(5, 6)}${row(7, 8)}` });

// Page 17 — 4.10 (wide) + 4.11–4.12
pages.push({ html: `${fig(9, true)}${row(10, 11)}
<div class="callout obs"><b>Observations from the output.</b> Every screen keeps the same bilingual (Bengali-first) layout, colour-coded status badges and navigation, so a citizen who learns one page can use all of them. Real photos, map pins and timelines confirm that uploads, geolocation and status logging work end-to-end, and the chatbot shows that a complete complaint can be prepared from a short Bengali conversation.</div>` });

// Page 18 — Capture environment, files and how-to box
pages.push({ html: `
<h2 data-toc="4.13 Screenshot Environment and Files">4.13 Screenshot Environment and Files</h2>
<p class="note-sm">All twelve screenshots were taken from the same build so that they are consistent with the source code in Section 3.</p>
<table class="grid small">
  <thead><tr><th style="width:28%">Item</th><th>Details</th></tr></thead>
  <tbody>
    <tr><td>Browser</td><td>Google Chrome (Chromium engine), 100% zoom, 1280 × 800 viewport, light theme except Figure 4.12</td></tr>
    <tr><td>Application</td><td>Production build (<code>npm run build</code> → <code>node dist/server.js</code>) on port 3000; the address bar shows the deployed domain <code>city-problem-reporter.vercel.app</code></td></tr>
    <tr><td>Accounts</td><td>Guest for Figures 4.1–4.3, 4.6, 4.7 and 4.11; citizen account for 4.4, 4.5, 4.10 and 4.12; administrator account for 4.8 and 4.9</td></tr>
    <tr><td>Data</td><td>10 demo complaints from <code>npm run seed</code>; four of them carry photos uploaded through the storage service (WebP)</td></tr>
  </tbody>
</table>
<table class="grid small files files2">
  <thead><tr><th style="width:7%">Fig.</th><th style="width:25%">File name</th><th style="width:18%">URL path</th><th style="width:7%">Fig.</th><th style="width:25%">File name</th><th>URL path</th></tr></thead>
  <tbody>
    ${[0, 1, 2, 3, 4, 5].map((i) => [i, i + 6].map((k) => `<td>4.${k + 1}</td><td><code>${SHOTS[k][0]}.png</code></td><td>${['/', '/register', '/login', '/complaints/new', '/complaints/my', '/complaint/:id', '/map', '/admin', '/admin/complaints', '/dashboard + chat', '/track?id=', '/dashboard (dark)'][k]}</td>`).join('')).map((r) => `<tr>${r}</tr>`).join('')}
  </tbody>
</table>
<table class="grid small">
  <thead><tr><th style="width:48%">Sample complaint</th><th style="width:20%">Category</th><th style="width:17%">Area</th><th>Status</th></tr></thead>
  <tbody>
    <tr><td>Large pothole at Mirpur 10 roundabout</td><td>POTHOLE</td><td>Mirpur</td><td>Resolved</td></tr>
    <tr><td>Severe waterlogging after rain at Shantinagar</td><td>WATERLOGGING</td><td>Shantinagar</td><td>In Progress</td></tr>
    <tr><td>Streetlights not working on Gulshan Avenue</td><td>STREETLIGHT</td><td>Gulshan</td><td>Resolved</td></tr>
  </tbody>
</table>
<div class="callout how">
  <b>How to capture or update the screenshots</b>
  <ol>
    <li>Run <code>npm run dev</code> on the server (after <code>npm install</code>, filling in <code>.env</code> and <code>npm run seed</code>).</li>
    <li>Open <code>http://localhost:3000</code> in Google Chrome and log in with the role shown above.</li>
    <li>On Windows press <kbd>Win</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd>; on Mac press <kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>4</kbd>, and select the browser window.</li>
    <li>Save as PNG with the file name above inside <code>images/screenshots/</code>; the figure updates automatically.</li>
  </ol>
</div>` });

// Page 19 — Conclusion (1)
pages.push({ html: `
<h1 class="sec" id="s5" data-toc="5. Conclusion">5. Conclusion</h1>
<h2 data-toc="5.1 Summary of the Work">5.1 Summary of the Work</h2>
<p>In this project, we designed, implemented and deployed <b>City Problem Reporter</b>, a production-ready civic complaint management system. Citizens can report problems with a photo and an exact location, follow each complaint through a transparent timeline and interact with an AI assistant in their own language. Administrators manage the complete workflow from a secure dashboard with charts, filters, bulk actions, audit logs and CSV export, while the public map and tracking page keep the process open to everyone.</p>
<h2 data-toc="5.2 Key Achievements">5.2 Key Achievements</h2>
<ul class="tight">
  <li>A complete, layered TypeScript code base (routes, controllers, services) with strict type checking and Zod validation.</li>
  <li>Defence-in-depth security: bcrypt hashing, rotating JWT refresh tokens, CSRF tokens, helmet headers and rate limiting.</li>
  <li>An AI chatbot that uses tool calling and streaming to create structured complaints from a natural conversation.</li>
  <li>A responsive, bilingual (Bengali/English) interface with dark mode, accessible touch targets and live maps.</li>
  <li>Continuous deployment on Vercel with a managed Supabase database and storage.</li>
</ul>
<h2 data-toc="5.3 Challenges and Solutions">5.3 Challenges Faced and How They Were Solved</h2>
<table class="grid small">
  <thead><tr><th style="width:36%">Challenge</th><th>Solution</th></tr></thead>
  <tbody>
    <tr><td>Large photos from mobile phones slowed down pages</td><td>Server-side compression to WebP with sharp, size limits in multer</td></tr>
    <tr><td>Inaccurate or missing locations</td><td>Map picker with draggable marker, GPS button and reverse geocoding fallback</td></tr>
    <tr><td>Keeping secret keys away from the browser</td><td>All Supabase and AI calls proxied through the Express server</td></tr>
    <tr><td>AI model might invent data or submit by mistake</td><td>Tool calling with validation and a mandatory Confirm step</td></tr>
    <tr><td>Map tiles blocked in production</td><td>Correct referrer policy and the official OpenStreetMap tile URL</td></tr>
    <tr><td>Serverless deployment of an Express app</td><td>Single Vercel function entry with static assets served separately</td></tr>
  </tbody>
</table>` });

// Page 20 — Conclusion (2)
pages.push({ html: `
<h2 data-toc="5.4 Learning Outcomes">5.4 Learning Outcomes</h2>
<ul class="tight">
  <li><b>${P('[Member 1 Name]')}</b> (backend &amp; API): designing a REST API with Express and TypeScript, middleware pipelines and JWT-based authentication.</li>
  <li><b>${P('[Member 2 Name]')}</b> (database &amp; storage): relational modelling in PostgreSQL, constraints and enums, and cloud object storage with Supabase.</li>
  <li><b>${P('[Member 3 Name]')}</b> (frontend &amp; maps): responsive UI with EJS and Tailwind CSS, Leaflet maps, Chart.js and accessibility.</li>
  <li><b>${P('[Member 4 Name]')}</b> (AI, testing &amp; documentation): prompt design, tool calling, streaming with SSE, testing and technical writing.</li>
</ul>
<h2 data-toc="5.5 Future Enhancements">5.5 Future Enhancements</h2>
<ul class="tight">
  <li><b>Mobile app version:</b> native Android and iOS apps (for example with React Native) using the existing REST API.</li>
  <li><b>Multi-language support:</b> more languages beyond Bengali and English through the existing i18n module.</li>
  <li><b>Integration with municipal APIs:</b> automatic forwarding of complaints to the responsible city corporation department.</li>
  <li><b>Real-time notifications:</b> SMS and e-mail alerts to citizens whenever the status of their complaint changes.</li>
  <li><b>Advanced analytics:</b> heat-maps, resolution-time reports and predictive insights for administrators.</li>
</ul>
<h2 data-toc="5.6 Closing Statement">5.6 Closing Statement</h2>
<p>City Problem Reporter shows how modern web technologies and artificial intelligence can make civic participation simple, transparent and accountable. By turning scattered complaints into structured, location-aware data, the system helps authorities act faster and helps citizens see that their voice makes a difference.</p>
<p class="bn">পরিশেষে বলা যায়, এই প্রকল্পের মাধ্যমে আমরা একটি বাস্তবসম্মত, নিরাপদ ও ব্যবহারবান্ধব নাগরিক সেবা তৈরি করেছি, যা শহরের সমস্যা সমাধানে নাগরিক ও কর্তৃপক্ষের মধ্যে কার্যকর সেতুবন্ধন তৈরি করতে পারে।</p>
<h3>References</h3>
<ol class="refs">
  <li>Express.js Documentation — https://expressjs.com</li>
  <li>Supabase Documentation (Database &amp; Storage) — https://supabase.com/docs</li>
  <li>OpenAI API Reference, Chat Completions &amp; Function Calling — https://platform.openai.com/docs</li>
  <li>Leaflet Documentation and OpenStreetMap Tile Usage Policy — https://leafletjs.com · https://operations.osmfoundation.org</li>
</ol>` });

// ─── TOC ─────────────────────────────────────────────────────────────────────
const TOTAL = pages.length;
const tocItems = [];
pages.forEach((pg, i) => {
  const re = /<(h1|h2)[^>]*data-toc="([^"]+)"/g;
  let m;
  while ((m = re.exec(pg.html))) tocItems.push({ level: m[1], text: m[2], page: i + 1 });
});
pages[1].html = `
<h1 class="sec">Table of Contents</h1>
<div class="toc">
${tocItems.map((t) => `<div class="toc-row ${t.level}"><span class="t">${t.text}</span><span class="dots"></span><span class="p">${t.page}</span></div>`).join('\n')}
</div>
<h3 class="lof-h">List of Figures</h3>
<div class="toc lof">
  <div class="toc-row h2"><span class="t">Figure 2.1 &nbsp;High-level system architecture</span><span class="dots"></span><span class="p">7</span></div>
  <div class="toc-row h2"><span class="t">Code 1–${figCounter} &nbsp;Source code excerpts (VS Code)</span><span class="dots"></span><span class="p">9–14</span></div>
  <div class="toc-row h2"><span class="t">Figure 4.1–4.12 &nbsp;Output screenshots</span><span class="dots"></span><span class="p">15–17</span></div>
</div>`;

// ─── CSS ─────────────────────────────────────────────────────────────────────
const CSS = fs.readFileSync(path.join(__dirname, 'style.css'), 'utf8');

const body = pages.map((pg, i) => {
  const n = i + 1;
  const chrome = pg.cover ? '' : `
  <div class="hdr"><span>Uttara University</span><span>City Problem Reporter — Assignment</span></div>
  <div class="ftr">Page ${n} of ${TOTAL}</div>`;
  return `<section class="page${pg.cover ? ' cover-page' : ''}" id="page-${n}">${chrome}
  <div class="content">${pg.html}</div>
</section>`;
}).join('\n');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>City Problem Reporter — Assignment (Uttara University)</title>
<!-- Fonts: Hind Siliguri (Bengali), Tinos (Times-compatible fallback), JetBrains Mono (code) -->
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&family=Tinos:ital,wght@0,400;0,700;1,400&display=swap" rel="stylesheet">
<style>
${CSS}
</style>
</head>
<body>
<div class="toolbar no-print">
  <span>City Problem Reporter — Assignment · ${TOTAL} pages · A4</span>
  <button type="button" onclick="window.print()">Print / Save as PDF</button>
</div>
${body}
</body>
</html>
`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'City-Problem-Reporter-Assignment.html'), html);
console.log('pages', TOTAL, 'code figs', figCounter, 'bytes', html.length);
