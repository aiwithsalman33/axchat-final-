import type { TemplateButton } from '@/types';

/**
 * Ready-made WhatsApp message templates. Picking one fills the create form;
 * the user reviews it, renames if they like, and submits it to Meta as usual.
 * Bodies follow Meta's rules: numbered variables with sample values, and no
 * variable at the very start or end of the body.
 */
export type StarterUseCase = 'sales' | 'orders' | 'support' | 'engagement' | 'appointments';

export interface StarterTemplate {
  id: string;
  useCase: StarterUseCase;
  title: string;
  name: string;
  category: 'Marketing' | 'Utility';
  header?: string;
  body: string;
  samples: string[];
  footer?: string;
  buttons?: TemplateButton[];
}

export const STARTER_USE_CASES: StarterUseCase[] = ['sales', 'orders', 'support', 'engagement', 'appointments'];

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'welcome',
    useCase: 'engagement',
    title: 'Welcome message',
    name: 'welcome_new_contact',
    category: 'Marketing',
    header: 'Welcome aboard!',
    body: 'Hi {{1}}, thanks for connecting with {{2}}. Reply to this message any time and our team will help you out.',
    samples: ['Aisha', 'our store'],
    buttons: [
      { type: 'QUICK_REPLY', text: 'See offers' },
      { type: 'QUICK_REPLY', text: 'Talk to us' },
    ],
  },
  {
    id: 'offer',
    useCase: 'sales',
    title: 'Limited-time offer',
    name: 'limited_time_offer',
    category: 'Marketing',
    header: 'Special offer for you',
    body: 'Hi {{1}}, enjoy {{2}} off your next order. Use the code below before the offer ends on {{3}}.',
    samples: ['Aisha', '20%', '31 December'],
    footer: 'Reply STOP to opt out',
    buttons: [{ type: 'COPY_CODE', text: 'Copy code', example: 'SAVE20' }],
  },
  {
    id: 'cart',
    useCase: 'sales',
    title: 'Abandoned cart reminder',
    name: 'cart_reminder',
    category: 'Marketing',
    body: 'Hi {{1}}, you left {{2}} in your cart. Complete your order now before it sells out.',
    samples: ['Aisha', 'Classic white sneakers'],
    buttons: [{ type: 'URL', text: 'View cart', url: 'https://example.com/cart' }],
  },
  {
    id: 'launch',
    useCase: 'sales',
    title: 'New product launch',
    name: 'new_product_launch',
    category: 'Marketing',
    header: 'Just launched',
    body: 'Hi {{1}}, our new {{2}} is here! Be one of the first to try it. Tap below to explore.',
    samples: ['Aisha', 'summer collection'],
    buttons: [{ type: 'URL', text: 'Shop now', url: 'https://example.com' }],
  },
  {
    id: 'order-confirmed',
    useCase: 'orders',
    title: 'Order confirmation',
    name: 'order_confirmation',
    category: 'Utility',
    header: 'Order confirmed',
    body: 'Hi {{1}}, your order {{2}} is confirmed. Total: {{3}}. We will message you when it ships.',
    samples: ['Aisha', '#10234', '₹1,499'],
  },
  {
    id: 'shipped',
    useCase: 'orders',
    title: 'Order shipped',
    name: 'order_shipped',
    category: 'Utility',
    body: 'Good news {{1}}! Your order {{2}} has shipped and should arrive by {{3}}. Track it with the button below.',
    samples: ['Aisha', '#10234', 'Friday'],
    buttons: [{ type: 'URL', text: 'Track order', url: 'https://example.com/track' }],
  },
  {
    id: 'payment-reminder',
    useCase: 'orders',
    title: 'Payment reminder',
    name: 'payment_reminder',
    category: 'Utility',
    body: 'Hi {{1}}, this is a reminder that your payment of {{2}} is due on {{3}}. Please ignore this if already paid.',
    samples: ['Aisha', '₹2,000', '5 January'],
    buttons: [{ type: 'URL', text: 'Pay now', url: 'https://example.com/pay' }],
  },
  {
    id: 'appointment',
    useCase: 'appointments',
    title: 'Appointment reminder',
    name: 'appointment_reminder',
    category: 'Utility',
    body: 'Hi {{1}}, this is a reminder of your appointment on {{2}} at {{3}}. Reply to confirm or reschedule.',
    samples: ['Aisha', '28 December', '11:00 AM'],
    buttons: [
      { type: 'QUICK_REPLY', text: 'Confirm' },
      { type: 'QUICK_REPLY', text: 'Reschedule' },
    ],
  },
  {
    id: 'booking',
    useCase: 'appointments',
    title: 'Booking confirmed',
    name: 'booking_confirmed',
    category: 'Utility',
    header: 'Booking confirmed',
    body: 'Thanks {{1}}, your booking for {{2}} is confirmed. Booking ID: {{3}}. See you soon.',
    samples: ['Aisha', 'a table for 2', 'BK-5521'],
  },
  {
    id: 'ticket',
    useCase: 'support',
    title: 'Support ticket update',
    name: 'support_ticket_update',
    category: 'Utility',
    body: 'Hi {{1}}, your support request {{2}} is now {{3}}. Reply here if you need anything else.',
    samples: ['Aisha', '#4512', 'resolved'],
  },
  {
    id: 'feedback',
    useCase: 'support',
    title: 'Feedback request',
    name: 'feedback_request',
    category: 'Marketing',
    body: 'Hi {{1}}, how was your experience with us? Tap a button below to rate us. It takes a second.',
    samples: ['Aisha'],
    buttons: [
      { type: 'QUICK_REPLY', text: 'Great' },
      { type: 'QUICK_REPLY', text: 'Okay' },
      { type: 'QUICK_REPLY', text: 'Not good' },
    ],
  },
  {
    id: 'reengage',
    useCase: 'engagement',
    title: 'We miss you',
    name: 'we_miss_you',
    category: 'Marketing',
    body: 'Hi {{1}}, it has been a while! Here is {{2}} off to welcome you back. Valid this week only.',
    samples: ['Aisha', '15%'],
    footer: 'Reply STOP to opt out',
    buttons: [{ type: 'URL', text: 'Shop now', url: 'https://example.com' }],
  },
  {
    id: 'event',
    useCase: 'engagement',
    title: 'Event invitation',
    name: 'event_invitation',
    category: 'Marketing',
    header: "You're invited",
    body: 'Hi {{1}}, join us for {{2}} on {{3}}. Seats are limited, so reserve yours today.',
    samples: ['Aisha', 'our live product demo', '10 January'],
    buttons: [{ type: 'URL', text: 'Reserve seat', url: 'https://example.com/event' }],
  },
];
