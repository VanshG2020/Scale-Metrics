// Fictional clients. Each contact keeps the same address across their records.
// Day offsets are relative to import time so a new demo has a coherent timeline.
const clients = [
  ['Nila Rao', 'Mitti & Loom', 'nila.loom@example.com'],
  ['Kabir Menon', 'Loopline Cycles', 'kabir.loop@example.com'],
  ['Meera Iyer', 'Paper Kite Studio', 'meera.kite@example.com'],
  ['Asha Das', 'Canopy Kitchen', 'asha.canopy@example.com'],
  ['Rohan Shah', 'Parcel Finch', 'rohan.finch@example.com'],
  ['Zoya Sen', 'Clay Sunday', 'zoya.clay@example.com'],
  ['Ishan Roy', 'Monsoon Maps', 'ishan.maps@example.com'],
  ['Tara Nair', 'Seedling Desk', 'tara.desk@example.com']
];
const rows = [];
function add(kind, name, status, message, daysAgo, email = '') {
  rows.push({ kind, name, status, message, daysAgo, email });
}
function clientRecord(kind, index, status, message, daysAgo) {
  const [person, company, email] = clients[index];
  const title = kind === 'enquiry' ? person + ' · ' + company :
    company + ' · DEMO-' + (kind === 'quotation' ? 'Q' : 'O') + (101 + index);
  add(kind, title, status, message, daysAgo, email);
}

add('service', 'Graphic Design', 'Published',
  'Give your brand a consistent look across social posts, ads and print.', 75);
add('service', 'Lead Generation', 'Published',
  'Turn visits into qualified enquiries with focused landing pages and forms.', 74);
add('service', 'Email Marketing', 'Published',
  'Welcome new customers and bring regulars back with timely newsletters.', 73);
add('service', 'Marketing Analytics', 'Published',
  'See which channels bring in calls, sign-ups and sales with monthly reports.', 72);

clientRecord('enquiry', 0, 'Completed',
  'Can you help people find our handwoven cushion covers when they search for cotton home textiles?', 65);
clientRecord('enquiry', 1, 'Completed',
  'We run a bicycle workshop in Indiranagar. Could we make a series of short repair videos for Instagram?', 60);
clientRecord('enquiry', 2, 'Completed',
  'We have 24 places in our weekend printmaking workshops. We need help promoting the new sessions.', 54);
clientRecord('enquiry', 3, 'In progress',
  'Our lunch menu changes every Monday. Can you set up a weekly email for customers who opt in?', 29);
clientRecord('enquiry', 4, 'In progress',
  'We deliver for small retailers across Bengaluru. We want store owners to request a pickup estimate online.', 22);
clientRecord('enquiry', 5, 'In progress',
  'We need matching packaging inserts and social templates for a new range of ceramic planters.', 12);
clientRecord('enquiry', 6, 'New',
  'Could you track which blog posts lead to bookings for our guided heritage walks?', 2);
clientRecord('enquiry', 7, 'New',
  'Can we start with a monthly content calendar for our coworking spaces in Jayanagar and HSR Layout?', 1);

clientRecord('quotation', 0, 'Completed',
  '₹24,000 for keyword research, a technical audit and new copy for 12 product pages. Four weeks.', 62);
clientRecord('quotation', 1, 'Completed',
  '₹18,000 for six repair reels, captions and a four-week posting calendar. One shoot included.', 57);
clientRecord('quotation', 2, 'Completed',
  '₹15,000 for two ad concepts, registration tracking and a three-week campaign. Ad spend is separate.', 52);
clientRecord('quotation', 3, 'Completed',
  '₹12,000 for a welcome email, a reusable menu template and four weekly newsletters.', 26);
clientRecord('quotation', 4, 'Completed',
  '₹28,000 for a pickup request page, form validation and a dashboard showing enquiry sources.', 19);
clientRecord('quotation', 5, 'Completed',
  '₹16,500 for two printed insert designs and ten editable social templates. Includes two revision rounds.', 8);

clientRecord('order', 0, 'Completed',
  'SEO · ₹24,000. Published 12 rewritten product pages and supplied a search visibility report.', 58);
clientRecord('order', 1, 'Completed',
  'Social media · ₹18,000. Delivered six captioned repair videos and the posting calendar.', 53);
clientRecord('order', 2, 'Completed',
  'Paid ads · ₹15,000. Ran both workshop creatives and delivered a registration report.', 48);
clientRecord('order', 3, 'In progress',
  'Email marketing · ₹12,000. The welcome email is ready. Waiting for approval of the second menu.', 23);
clientRecord('order', 4, 'In progress',
  'Lead generation · ₹28,000. The pickup form is ready for mobile testing. Source reports are in progress.', 15);
clientRecord('order', 5, 'New',
  'Graphic design · ₹16,500. Begin the packaging layouts once the product photos arrive.', 4);

add('portfolio', 'Mitti & Loom · Product search', 'Published',
  'A sample SEO project for a textile shop. We grouped cushion covers by fabric and size, then rewrote product titles to match how shoppers search.', 25);
add('portfolio', 'Loopline Cycles · Fix it in 30', 'Published',
  'A sample video series for a neighbourhood cycle workshop. Six short clips cover everyday fixes, from checking tyre pressure to adjusting a saddle.', 20);
add('portfolio', 'Paper Kite Studio · Print weekends', 'Published',
  'A sample ad campaign for weekend art classes. Two designs show the printing process and the finished print, each linking to a class booking page.', 18);

add('review', 'Sample review · Mitti & Loom', 'Published',
  '“Our team now uses the same fabric and sizing terms on every page. It’s much easier to show a customer the right cushion cover.”', 16);
add('review', 'Sample review · Loopline Cycles', 'Draft',
  '“The repair videos were easy to follow. We now send the tyre pressure clip to customers after their first service.”', 13);
add('review', 'Sample review · Paper Kite Studio', 'Draft',
  '“The booking report showed us which ad brought people to the Saturday workshop. That helped us plan the next class.”', 9);

module.exports = rows;
