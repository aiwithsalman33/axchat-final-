/**
 * The in-app setup guide (/guide): step-by-step instructions for every
 * feature, including connecting WhatsApp and Meta Ads end to end.
 *
 * Each step has a `shot`: a screenshot-style picture drawn in code (see
 * components/guide/mock-screen.tsx). Numbered markers (`mark`) point at
 * the field or button the step talks about. To use a real screenshot
 * instead, put the image in /public/guide/ and set `shot.image` to its path
 * (for example '/guide/whatsapp-1.png'); the drawn mock is then replaced.
 *
 * `{{WEBHOOK}}` in any text is replaced with this deployment's WhatsApp
 * webhook URL.
 */

export interface ShotField {
  label: string;
  value?: string;
  /** Numbered marker shown on this field. */
  mark?: number;
  /** Render as a toggle/checkbox row instead of an input. */
  toggle?: boolean;
}

export interface ShotButton {
  label: string;
  primary?: boolean;
  mark?: number;
}

export interface Shot {
  /** Ax Chat screen, or a Meta (Business / Developers) screen. */
  frame: 'app' | 'meta';
  url: string;
  title: string;
  /** Left menu items; the one starting with '*' is shown active. */
  nav?: string[];
  fields?: ShotField[];
  buttons?: ShotButton[];
  /** Card-style list items instead of a form. */
  cards?: { label: string; sub?: string; mark?: number }[];
  /** A real screenshot to show instead of the drawn mock. */
  image?: string;
}

export interface GuideStep {
  title: string;
  body: string;
  /** Bullet points, each a short instruction. */
  points?: string[];
  tip?: string;
  shot?: Shot;
}

export interface Guide {
  id: string;
  title: string;
  summary: string;
  group: 'start' | 'connect' | 'features' | 'advanced';
  minutes: number;
  /** Where in the app this lives. */
  link?: { href: string; label: string };
  before?: string[];
  steps: GuideStep[];
}

export const GUIDE_GROUPS: { id: Guide['group']; label: string }[] = [
  { id: 'start', label: 'Getting started' },
  { id: 'connect', label: 'Connect Meta' },
  { id: 'features', label: 'Features' },
  { id: 'advanced', label: 'Advanced' },
];

const APP_NAV = ['Dashboard', 'Chats', 'Contacts', 'Leads', 'Campaigns', 'Templates', 'Automation', 'Settings'];
const nav = (active: string) => APP_NAV.map((n) => (n === active ? `*${n}` : n));

export const GUIDES: Guide[] = [
  // ───────────────────────────── Getting started
  {
    id: 'account',
    title: 'Create your account & workspace',
    summary: 'Sign up, get approved and set up your profile.',
    group: 'start',
    minutes: 3,
    link: { href: '/settings?tab=profile', label: 'Open profile' },
    steps: [
      {
        title: 'Sign up',
        body: 'Go to the sign-up page and create your account with your work email and a strong password.',
        points: ['Enter your full name, email and password.', 'Open the confirmation email and click the link.'],
        shot: {
          frame: 'app',
          url: '/signup',
          title: 'Create your account',
          fields: [
            { label: 'Full name', value: 'Aisha Khan', mark: 1 },
            { label: 'Work email', value: 'aisha@yourbrand.com', mark: 1 },
            { label: 'Password', value: '••••••••••' },
          ],
          buttons: [{ label: 'Create account', primary: true, mark: 2 }],
        },
      },
      {
        title: 'Wait for approval',
        body: 'Every new workspace is reviewed by our team. You get an email as soon as yours is approved, usually within a few hours. Your workspace is created automatically and you are its owner.',
      },
      {
        title: 'Complete your profile',
        body: 'Open Settings → Your profile. Add your photo, name and preferred language so your team recognises you in chats.',
        shot: {
          frame: 'app',
          url: '/settings?tab=profile',
          title: 'Your profile',
          nav: nav('Settings'),
          fields: [
            { label: 'Profile photo', value: 'Upload image', mark: 1 },
            { label: 'Full name', value: 'Aisha Khan' },
            { label: 'Language', value: 'English', mark: 2 },
          ],
          buttons: [{ label: 'Save changes', primary: true, mark: 3 }],
        },
      },
      {
        title: 'Take the product tour',
        body: 'The dashboard opens a short guided tour the first time you visit. You can replay it any time from the Product tour card at the bottom of the dashboard.',
      },
    ],
  },

  // ───────────────────────────── Connect: WhatsApp
  {
    id: 'whatsapp',
    title: 'Connect WhatsApp (Meta Cloud API)',
    summary: 'End-to-end: Meta Business, developer app, phone number, permanent token, webhook and a live test.',
    group: 'connect',
    minutes: 25,
    link: { href: '/settings?tab=whatsapp', label: 'Open WhatsApp settings' },
    before: [
      'A Meta (Facebook) account with admin access to your business.',
      'A phone number that is NOT currently registered on the WhatsApp or WhatsApp Business app (or delete that account first).',
      'Your business website and legal business name for verification.',
    ],
    steps: [
      {
        title: 'Create or open your Meta Business portfolio',
        body: 'Go to business.facebook.com and create a business portfolio (or open your existing one).',
        points: [
          'Business Settings → Business info: fill in legal name, address and website.',
          'Start Business verification under Security Centre. Unverified businesses can only message 250 people a day.',
        ],
        shot: {
          frame: 'meta',
          url: 'business.facebook.com/settings',
          title: 'Business settings',
          nav: ['*Business info', 'Users', 'Accounts', 'WhatsApp accounts', 'System users', 'Security Centre'],
          fields: [
            { label: 'Legal business name', value: 'Your Brand Pvt Ltd', mark: 1 },
            { label: 'Website', value: 'https://yourbrand.com' },
            { label: 'Business verification', value: 'Start verification', mark: 2 },
          ],
        },
      },
      {
        title: 'Create a Meta developer app',
        body: 'Go to developers.facebook.com → My Apps → Create app.',
        points: [
          'Use case: choose "Other", then app type "Business".',
          'Name the app (for example "Ax Chat – Your Brand") and attach your business portfolio.',
        ],
        shot: {
          frame: 'meta',
          url: 'developers.facebook.com/apps/create',
          title: 'Create an app',
          cards: [
            { label: 'Other', sub: 'Choose this use case', mark: 1 },
            { label: 'Business', sub: 'App type', mark: 2 },
          ],
          buttons: [{ label: 'Create app', primary: true, mark: 3 }],
        },
      },
      {
        title: 'Add the WhatsApp product',
        body: 'In your app dashboard, find WhatsApp under "Add products" and click Set up. Select your business portfolio when asked.',
        shot: {
          frame: 'meta',
          url: 'developers.facebook.com/apps/…/dashboard',
          title: 'Add products to your app',
          cards: [
            { label: 'WhatsApp', sub: 'Set up', mark: 1 },
            { label: 'Facebook Login for Business', sub: 'Set up' },
            { label: 'Webhooks', sub: 'Set up' },
          ],
        },
      },
      {
        title: 'Add and verify your phone number',
        body: 'Open WhatsApp → API Setup. Under "Send and receive messages", click Add phone number.',
        points: [
          'Enter your display name (must match your business, Meta reviews it).',
          'Enter the number and verify it with the SMS or voice code.',
          'Copy the Phone number ID and the WhatsApp Business Account ID shown on this page; you need both later.',
        ],
        tip: 'You can test first with Meta’s free test number, then add your real number later.',
        shot: {
          frame: 'meta',
          url: 'developers.facebook.com/apps/…/whatsapp-business/wa-dev-console',
          title: 'API Setup',
          nav: ['Quickstart', '*API Setup', 'Configuration'],
          fields: [
            { label: 'From', value: '+91 98765 43210', mark: 1 },
            { label: 'Phone number ID', value: '1084xxxxxxxx216', mark: 2 },
            { label: 'WhatsApp Business Account ID', value: '2219xxxxxxxx904', mark: 3 },
          ],
          buttons: [{ label: 'Add phone number', mark: 1 }],
        },
      },
      {
        title: 'Set a two-step verification PIN',
        body: 'In WhatsApp Manager (business.facebook.com → WhatsApp accounts → Phone numbers), open your number → Two-step verification and set a 6-digit PIN. Ax Chat uses it to register the number so incoming messages reach you.',
        shot: {
          frame: 'meta',
          url: 'business.facebook.com/wa/manage/phone-numbers',
          title: 'Phone number settings',
          nav: ['Profile', '*Two-step verification', 'Messaging limits'],
          fields: [{ label: 'Six-digit PIN', value: '••••••', mark: 1 }],
          buttons: [{ label: 'Change PIN', primary: true }],
        },
      },
      {
        title: 'Create a permanent access token (System User)',
        body: 'Temporary tokens from API Setup expire in 24 hours. Create one that never expires:',
        points: [
          'Business Settings → Users → System users → Add. Name it "Ax Chat", role Admin.',
          'Click Assign assets: add your app (Full control) and your WhatsApp account (Full control).',
          'Click Generate new token, pick your app, set expiry to Never.',
          'Tick whatsapp_business_messaging and whatsapp_business_management, then Generate and copy the token.',
        ],
        tip: 'Copy the token immediately: Meta shows it only once. Store it somewhere safe.',
        shot: {
          frame: 'meta',
          url: 'business.facebook.com/settings/system-users',
          title: 'Generate new token',
          nav: ['Users', '*System users', 'Accounts', 'WhatsApp accounts'],
          fields: [
            { label: 'App', value: 'Ax Chat – Your Brand', mark: 1 },
            { label: 'Token expiration', value: 'Never', mark: 2 },
            { label: 'whatsapp_business_messaging', toggle: true, mark: 3 },
            { label: 'whatsapp_business_management', toggle: true, mark: 3 },
          ],
          buttons: [{ label: 'Generate token', primary: true, mark: 4 }],
        },
      },
      {
        title: 'Paste everything into Ax Chat',
        body: 'Open Settings → WhatsApp in Ax Chat and fill in the API credentials.',
        points: [
          'Phone Number ID and WhatsApp Business Account ID from step 4.',
          'Permanent access token from step 6.',
          'Webhook verify token: make up any secret word (for example axchat-2026-secret). You will paste the same word in Meta next.',
          'Two-step verification PIN from step 5.',
          'Click Save configuration. Tokens are stored encrypted.',
        ],
        shot: {
          frame: 'app',
          url: '/settings?tab=whatsapp',
          title: 'WhatsApp connection',
          nav: nav('Settings'),
          fields: [
            { label: 'Phone Number ID', value: '1084xxxxxxxx216', mark: 1 },
            { label: 'WhatsApp Business Account ID', value: '2219xxxxxxxx904', mark: 1 },
            { label: 'Permanent access token', value: 'EAAG••••••••••••', mark: 2 },
            { label: 'Webhook verify token', value: 'axchat-2026-secret', mark: 3 },
            { label: 'Two-step verification PIN', value: '••••••', mark: 4 },
          ],
          buttons: [{ label: 'Save configuration', primary: true, mark: 5 }],
        },
      },
      {
        title: 'Connect the webhook in Meta',
        body: 'Back in your Meta app: WhatsApp → Configuration → Webhook → Edit.',
        points: [
          'Callback URL: {{WEBHOOK}} (also shown in Ax Chat under Webhook configuration).',
          'Verify token: the same secret word you entered in Ax Chat.',
          'Click Verify and save, then under Webhook fields click Manage and Subscribe to "messages".',
        ],
        shot: {
          frame: 'meta',
          url: 'developers.facebook.com/apps/…/whatsapp-business/wa-settings',
          title: 'Configuration → Webhook',
          nav: ['Quickstart', 'API Setup', '*Configuration'],
          fields: [
            { label: 'Callback URL', value: '{{WEBHOOK}}', mark: 1 },
            { label: 'Verify token', value: 'axchat-2026-secret', mark: 2 },
            { label: 'messages', toggle: true, mark: 4 },
          ],
          buttons: [{ label: 'Verify and save', primary: true, mark: 3 }],
        },
      },
      {
        title: 'Publish the app',
        body: 'In the Meta app dashboard, switch App Mode from Development to Live (App settings → Basic needs a privacy policy URL first). In Development mode only test numbers work.',
      },
      {
        title: 'Verify and send a test message',
        body: 'In Ax Chat → Settings → WhatsApp, the status should show "Credentials valid" and "Registered". Click Verify with Meta if it doesn’t. Then send a WhatsApp message to your number from another phone: it appears in Chats within seconds.',
        tip: 'Nothing arriving? Check the webhook is subscribed to "messages", the app is Live, and the PIN is correct. Then click Verify with Meta.',
        shot: {
          frame: 'app',
          url: '/settings?tab=whatsapp',
          title: 'WhatsApp connection',
          nav: nav('Settings'),
          cards: [
            { label: 'Credentials valid', sub: 'Your access token authenticates with Meta', mark: 1 },
            { label: 'Registered', sub: 'Meta will deliver events to Ax Chat', mark: 1 },
          ],
          buttons: [{ label: 'Verify with Meta', mark: 2 }],
        },
      },
    ],
  },

  // ───────────────────────────── Connect: Meta Ads & Leads
  {
    id: 'meta-ads',
    title: 'Connect Meta Ads & Lead Ads',
    summary: 'See ad performance in Ax Chat and get every Facebook/Instagram lead as a CRM lead, instantly.',
    group: 'connect',
    minutes: 15,
    link: { href: '/settings?tab=meta', label: 'Open Meta Ads settings' },
    before: [
      'Admin access to the Meta Business portfolio that owns your ad accounts and Pages.',
      'The Meta developer app from the WhatsApp guide (or create one the same way).',
    ],
    steps: [
      {
        title: 'Give the system user your ad accounts and Pages',
        body: 'Business Settings → Users → System users → select "Ax Chat" → Assign assets.',
        points: [
          'Ad accounts: tick each ad account, permission "View performance".',
          'Pages: tick each Page that runs Lead Ads, with "Advertise" (needed to receive leads) and "Content".',
        ],
        shot: {
          frame: 'meta',
          url: 'business.facebook.com/settings/system-users',
          title: 'Assign assets',
          nav: ['Users', '*System users', 'Accounts'],
          cards: [
            { label: 'Ad accounts → Your Brand Ads', sub: 'View performance', mark: 1 },
            { label: 'Pages → Your Brand', sub: 'Advertise, Content', mark: 2 },
          ],
          buttons: [{ label: 'Save changes', primary: true }],
        },
      },
      {
        title: 'Generate a token with the ads permissions',
        body: 'On the same system user click Generate new token, pick your app, expiry Never, and tick these permissions:',
        points: [
          'ads_read',
          'leads_retrieval',
          'pages_show_list, pages_read_engagement',
          'pages_manage_metadata, pages_manage_ads',
        ],
        tip: 'Ax Chat only reads ad data and leads. It never creates or edits your ads.',
        shot: {
          frame: 'meta',
          url: 'business.facebook.com/settings/system-users',
          title: 'Generate new token',
          nav: ['Users', '*System users'],
          fields: [
            { label: 'ads_read', toggle: true, mark: 1 },
            { label: 'leads_retrieval', toggle: true, mark: 1 },
            { label: 'pages_show_list', toggle: true, mark: 1 },
            { label: 'pages_manage_metadata', toggle: true, mark: 1 },
            { label: 'pages_manage_ads', toggle: true, mark: 1 },
          ],
          buttons: [{ label: 'Generate token', primary: true, mark: 2 }],
        },
      },
      {
        title: 'Connect in Ax Chat',
        body: 'Open Settings → Meta Ads & Leads, paste the token and click Connect. Ax Chat lists every ad account and Page the token can see.',
        shot: {
          frame: 'app',
          url: '/settings?tab=meta',
          title: 'Meta Ads & Leads',
          nav: nav('Settings'),
          fields: [{ label: 'Access token', value: 'EAAG••••••••••••', mark: 1 }],
          buttons: [{ label: 'Connect', primary: true, mark: 2 }],
        },
      },
      {
        title: 'Pick ad accounts and Pages',
        body: 'Tick the ad accounts to report on and the Pages whose Lead Ads should create leads, then click Save selection. Each Page should show "Receiving leads".',
        tip: '"Needs Advertise task" on a Page means the system user lacks the Advertise permission on it; fix it in step 1.',
        shot: {
          frame: 'app',
          url: '/settings?tab=meta',
          title: 'Meta Ads & Leads',
          nav: nav('Settings'),
          fields: [
            { label: 'Ad account: Your Brand Ads', toggle: true, mark: 1 },
            { label: 'Page: Your Brand  ·  Receiving leads', toggle: true, mark: 2 },
          ],
          buttons: [{ label: 'Save selection', primary: true, mark: 3 }],
        },
      },
      {
        title: 'Map lead form fields',
        body: 'Under Lead form fields, choose where each question of your Meta lead forms is saved (name, phone, email or a custom field). Forms appear after their first lead.',
      },
      {
        title: 'Send a test lead',
        body: 'Open Meta’s Lead Ads Testing Tool (developers.facebook.com/tools/lead-ads-testing), pick your Page and form, and click Create lead. Within a minute it shows up in Ax Chat → Leads.',
        shot: {
          frame: 'meta',
          url: 'developers.facebook.com/tools/lead-ads-testing',
          title: 'Lead Ads Testing Tool',
          fields: [
            { label: 'Page', value: 'Your Brand', mark: 1 },
            { label: 'Form', value: 'Free consultation form', mark: 1 },
          ],
          buttons: [{ label: 'Create lead', primary: true, mark: 2 }],
        },
      },
      {
        title: 'View ad reports',
        body: 'Open Ad reports from the left menu to see spend, results and cost per lead for the ad accounts you picked.',
      },
    ],
  },

  // ───────────────────────────── Features
  {
    id: 'team',
    title: 'Invite your team & assign chats',
    summary: 'Add teammates with the right role and share incoming chats automatically.',
    group: 'features',
    minutes: 4,
    link: { href: '/settings?tab=members', label: 'Open team members' },
    steps: [
      {
        title: 'Create an invite',
        body: 'Settings → Team members → Invite. Choose a role and share the invite link (by WhatsApp or email).',
        points: [
          'Admin: manages settings, team and everything else.',
          'Agent: replies to chats and works leads.',
          'Viewer: read-only.',
        ],
        shot: {
          frame: 'app',
          url: '/settings?tab=members',
          title: 'Team members',
          nav: nav('Settings'),
          fields: [
            { label: 'Role', value: 'Agent', mark: 1 },
            { label: 'Features they can use', value: 'Chats, Contacts, Leads', mark: 2 },
          ],
          buttons: [{ label: 'Create invite link', primary: true, mark: 3 }],
        },
      },
      {
        title: 'Turn on auto-assign',
        body: 'Settings → Auto-assign shares new conversations across your agents (round robin), so no customer waits.',
      },
    ],
  },
  {
    id: 'contacts',
    title: 'Contacts, tags & custom fields',
    summary: 'Import your customer list and organise it for campaigns.',
    group: 'features',
    minutes: 5,
    link: { href: '/contacts', label: 'Open contacts' },
    steps: [
      {
        title: 'Import a CSV',
        body: 'Contacts → Import. Upload a CSV with a phone column in international format (e.g. +919876543210). Map extra columns to fields.',
        shot: {
          frame: 'app',
          url: '/contacts',
          title: 'Import contacts',
          nav: nav('Contacts'),
          fields: [
            { label: 'File', value: 'customers.csv', mark: 1 },
            { label: 'phone →', value: 'Phone number', mark: 2 },
            { label: 'city →', value: 'City (custom field)', mark: 2 },
          ],
          buttons: [{ label: 'Import', primary: true, mark: 3 }],
        },
      },
      {
        title: 'Create tags and fields',
        body: 'Settings → Fields & tags. Create tags like "VIP" or "Interested" and custom fields like City or Plan. Use them to filter contacts and target campaigns.',
      },
    ],
  },
  {
    id: 'inbox',
    title: 'Reply from the shared inbox',
    summary: 'Answer customers as a team, with quick replies and AI drafts.',
    group: 'features',
    minutes: 4,
    link: { href: '/inbox', label: 'Open chats' },
    steps: [
      {
        title: 'Work a conversation',
        body: 'Open Chats, pick a conversation, type and send. Assign it to a teammate, add tags, or add a private note only your team sees.',
        shot: {
          frame: 'app',
          url: '/inbox',
          title: 'Chats',
          nav: nav('Chats'),
          cards: [
            { label: 'Rahul Mehta', sub: 'Hi, is the summer offer still on?', mark: 1 },
            { label: 'Assign to: Aisha', sub: 'Tags: Interested', mark: 2 },
          ],
          buttons: [{ label: 'Send', primary: true, mark: 3 }],
        },
      },
      {
        title: 'Know the 24-hour rule',
        body: 'You can send free-form messages for 24 hours after the customer’s last message. After that, WhatsApp only allows an approved template. The chat shows when the window is closed.',
      },
      {
        title: 'Use quick replies',
        body: 'Save answers you send often in Settings → Quick replies, then type "/" in the message box to insert one.',
      },
    ],
  },
  {
    id: 'templates',
    title: 'Create message templates',
    summary: 'Build Meta-approved templates, or start from the ready-made library.',
    group: 'features',
    minutes: 5,
    link: { href: '/templates', label: 'Open templates' },
    steps: [
      {
        title: 'Start from the library',
        body: 'Templates → Template library. Pick a ready-made template (offer, order update, reminder…). It opens pre-filled in the editor.',
        shot: {
          frame: 'app',
          url: '/templates',
          title: 'Template library',
          nav: nav('Templates'),
          cards: [
            { label: 'Limited-time offer', sub: 'Marketing', mark: 1 },
            { label: 'Order shipped', sub: 'Utility' },
            { label: 'Appointment reminder', sub: 'Utility' },
          ],
        },
      },
      {
        title: 'Edit and submit',
        body: 'Adjust the text. Variables like {{1}} are filled per customer; give each a sample value. Choose the category and language, then click Submit to Meta.',
        points: ['Marketing: offers and promotions.', 'Utility: order, payment and appointment updates.'],
        shot: {
          frame: 'app',
          url: '/templates',
          title: 'New template',
          nav: nav('Templates'),
          fields: [
            { label: 'Name', value: 'limited_time_offer', mark: 1 },
            { label: 'Category', value: 'Marketing', mark: 2 },
            { label: 'Body', value: 'Hi {{1}}, enjoy {{2}} off…', mark: 3 },
            { label: 'Sample for {{1}}', value: 'Aisha', mark: 3 },
          ],
          buttons: [{ label: 'Submit to Meta', primary: true, mark: 4 }],
        },
      },
      {
        title: 'Wait for approval',
        body: 'Status moves from Pending to Approved, usually within minutes. If a template is Rejected, open it to see why, edit and resubmit.',
      },
    ],
  },
  {
    id: 'broadcasts',
    title: 'Send a campaign (broadcast)',
    summary: 'Message many contacts at once with an approved template.',
    group: 'features',
    minutes: 4,
    link: { href: '/broadcasts', label: 'Open campaigns' },
    steps: [
      {
        title: 'Create the campaign',
        body: 'Campaigns → New campaign. Choose an approved template, pick the audience (by tags or fields, or upload a CSV), fill in variables and send now or schedule.',
        shot: {
          frame: 'app',
          url: '/broadcasts/new',
          title: 'New campaign',
          nav: nav('Campaigns'),
          fields: [
            { label: 'Template', value: 'limited_time_offer', mark: 1 },
            { label: 'Audience', value: 'Tag: Interested (1,240)', mark: 2 },
            { label: '{{1}}', value: 'Contact name', mark: 3 },
            { label: 'When', value: 'Send now' },
          ],
          buttons: [{ label: 'Send campaign', primary: true, mark: 4 }],
        },
      },
      {
        title: 'Track results',
        body: 'Open the campaign to see sent, delivered, read, replied and failed per recipient. Only message people who agreed to hear from you.',
      },
    ],
  },
  {
    id: 'leads',
    title: 'Leads, forms & deals',
    summary: 'Capture leads, qualify them and move deals through your pipeline.',
    group: 'features',
    minutes: 5,
    link: { href: '/leads', label: 'Open leads' },
    steps: [
      {
        title: 'Collect leads',
        body: 'Leads arrive from Meta Lead Ads (see the Meta Ads guide) and from Forms you build in Forms → New form and share as a link or website embed.',
      },
      {
        title: 'Work the pipeline',
        body: 'Deals shows your pipeline as columns. Drag a deal to the next stage; set its value and owner. Configure stages and currency in Settings → Deals & currency.',
        shot: {
          frame: 'app',
          url: '/pipelines',
          title: 'Deals',
          nav: nav('Leads'),
          cards: [
            { label: 'New → Rahul Mehta', sub: '₹25,000', mark: 1 },
            { label: 'Qualified → Priya S.', sub: '₹40,000' },
            { label: 'Won → Kiran Rao', sub: '₹18,000' },
          ],
        },
      },
    ],
  },
  {
    id: 'automations',
    title: 'Automations & chatbot flows',
    summary: 'Auto-reply, route and follow up without code.',
    group: 'features',
    minutes: 6,
    link: { href: '/automations', label: 'Open automation' },
    steps: [
      {
        title: 'Create an automation',
        body: 'Automation → New. Pick a trigger (keyword, first message, new contact, tag added) and add steps: send message, wait, condition, add tag, assign, call webhook.',
        shot: {
          frame: 'app',
          url: '/automations/new',
          title: 'New automation',
          nav: nav('Automation'),
          cards: [
            { label: 'Trigger: Keyword "price"', mark: 1 },
            { label: 'Send message: Our plans start at…', mark: 2 },
            { label: 'Add tag: Interested', mark: 2 },
          ],
          buttons: [{ label: 'Turn on', primary: true, mark: 3 }],
        },
      },
      {
        title: 'Build a chatbot flow',
        body: 'Flows are interactive menus with buttons and lists. Drag nodes on the canvas, connect them, collect answers into fields and hand over to a person when needed. Publish to make it live.',
      },
    ],
  },
  {
    id: 'ai',
    title: 'AI agent',
    summary: 'AI-drafted replies and auto-replies trained on your business.',
    group: 'features',
    minutes: 5,
    link: { href: '/agents', label: 'Open AI agent' },
    steps: [
      {
        title: 'Choose a model',
        body: 'Settings → AI model: pick the provider and model used for replies.',
      },
      {
        title: 'Add your knowledge',
        body: 'In AI Agent, add FAQs, policies, prices and product details to the knowledge base. Agents then get one-click drafts in Chats; you can also turn on auto-reply with a per-chat limit.',
        shot: {
          frame: 'app',
          url: '/agents',
          title: 'AI Agent',
          nav: nav('Dashboard'),
          fields: [
            { label: 'Knowledge: Pricing.pdf', value: 'Indexed', mark: 1 },
            { label: 'Auto-reply', toggle: true, mark: 2 },
          ],
        },
      },
    ],
  },

  // ───────────────────────────── Advanced
  {
    id: 'api',
    title: 'API keys & webhooks',
    summary: 'Connect your own systems: send messages and sync contacts.',
    group: 'advanced',
    minutes: 5,
    link: { href: '/settings?tab=api', label: 'Open API keys' },
    steps: [
      {
        title: 'Create a key',
        body: 'Settings → API keys → New key. Choose its scopes (for example messages:send, contacts:write), copy the key once and store it securely. Send it as a Bearer token.',
      },
      {
        title: 'Receive events',
        body: 'Add a webhook URL to get events (new message, new lead) pushed to your system.',
      },
    ],
  },
  {
    id: 'branding',
    title: 'Logo & theme',
    summary: 'Request your workspace logo and colour.',
    group: 'advanced',
    minutes: 2,
    link: { href: '/settings?tab=logo', label: 'Open logo & theme' },
    steps: [
      {
        title: 'Send a request',
        body: 'Settings → Logo & theme: upload your logo and pick a colour, then submit. Our team reviews every branding change before it goes live; you’ll see the status on the same page.',
      },
    ],
  },
  {
    id: 'support',
    title: 'Getting help',
    summary: 'Reach our team, track your requests, and learn with videos.',
    group: 'advanced',
    minutes: 1,
    link: { href: '/settings?tab=support', label: 'Contact support' },
    steps: [
      {
        title: 'Contact support',
        body: 'Use Help & Support at the bottom of your dashboard (or Settings → Help & support). Describe the issue; it opens WhatsApp to our team with a ticket number, and you can follow the request status on the same page.',
      },
    ],
  },
];
