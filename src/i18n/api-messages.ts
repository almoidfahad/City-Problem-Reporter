/**
 * Bengali translations for the fixed English messages returned by the JSON API.
 *
 * Services and controllers keep throwing plain English messages (handy for logs
 * and tests); `utils/response.ts` swaps in the Bengali text when the visitor's
 * `lang` cookie is "bn", so toasts always match the UI language. Messages that
 * are not listed here are sent unchanged.
 */
export const API_MESSAGES_BN: Readonly<Record<string, string>> = {
  // ── Generic / infrastructure ──
  OK: 'ঠিক আছে',
  'Something went wrong': 'কিছু একটা সমস্যা হয়েছে',
  'Page not found': 'পৃষ্ঠাটি পাওয়া যায়নি',
  'Record not found': 'তথ্য পাওয়া যায়নি',
  'Validation failed': 'তথ্য যাচাই ব্যর্থ হয়েছে',
  'Please fix the highlighted fields': 'চিহ্নিত ঘরগুলো ঠিক করুন',
  'Malformed JSON body': 'অনুরোধের ফরম্যাট সঠিক নয়',
  'Request body is too large': 'অনুরোধটি অনেক বড়',
  'Invalid identifier or value format': 'আইডি বা মানের ফরম্যাট সঠিক নয়',
  'A database error occurred': 'ডাটাবেস ত্রুটি হয়েছে',
  'A record with the same unique value already exists': 'একই তথ্য আগে থেকেই আছে',
  'A required field is missing': 'একটি আবশ্যক ঘর খালি রয়েছে',
  'A value is out of the allowed range': 'একটি মান অনুমোদিত সীমার বাইরে',
  'Referenced record does not exist': 'সংশ্লিষ্ট তথ্যটি নেই',
  'Database is temporarily unreachable. Please try again shortly.': 'ডাটাবেসে সাময়িকভাবে সংযোগ করা যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।',
  'Database schema is not initialised': 'ডাটাবেস এখনো প্রস্তুত করা হয়নি',
  'Server is not allowed to access the database': 'সার্ভারের ডাটাবেসে প্রবেশের অনুমতি নেই',
  'Image storage is temporarily unreachable.': 'ছবি সংরক্ষণাগারে সাময়িকভাবে সংযোগ করা যাচ্ছে না।',
  'Too many requests, please try again in a few minutes.': 'অনেক বেশি অনুরোধ — কয়েক মিনিট পরে আবার চেষ্টা করুন।',
  'Too many authentication attempts. Please wait 15 minutes.': 'অনেকবার লগইনের চেষ্টা হয়েছে। ১৫ মিনিট অপেক্ষা করুন।',

  // ── Auth / account ──
  'Logged in successfully': 'সফলভাবে লগইন হয়েছে',
  'Logged out': 'লগআউট হয়েছে',
  'Registration successful': 'নিবন্ধন সফল হয়েছে',
  'Invalid e-mail or password': 'ই-মেইল বা পাসওয়ার্ড সঠিক নয়',
  'An account with this e-mail already exists': 'এই ই-মেইলে আগে থেকেই একটি অ্যাকাউন্ট আছে',
  'This account has been suspended': 'এই অ্যাকাউন্টটি স্থগিত করা হয়েছে',
  'This account has been suspended. Contact the city office.': 'এই অ্যাকাউন্টটি স্থগিত করা হয়েছে। সিটি অফিসে যোগাযোগ করুন।',
  'Account no longer exists': 'অ্যাকাউন্টটি আর নেই',
  'Session expired, please log in again': 'সেশনের মেয়াদ শেষ, আবার লগইন করুন',
  'No refresh token provided': 'সেশনের মেয়াদ শেষ, আবার লগইন করুন',
  'Administrator access is required for this area': 'এই অংশে শুধু প্রশাসকের প্রবেশাধিকার আছে',
  'Current password is incorrect': 'বর্তমান পাসওয়ার্ড সঠিক নয়',
  'Profile updated': 'প্রোফাইল আপডেট হয়েছে',

  // ── Complaints ──
  'Complaint submitted successfully': 'অভিযোগ সফলভাবে জমা হয়েছে',
  'Complaint updated': 'অভিযোগ আপডেট হয়েছে',
  'Complaint deleted': 'অভিযোগ মুছে ফেলা হয়েছে',
  'Complaint not found': 'অভিযোগটি পাওয়া যায়নি',
  'Only pending complaints can be edited': 'শুধু অপেক্ষমাণ অভিযোগ সম্পাদনা করা যায়',
  'Only pending complaints can be deleted': 'শুধু অপেক্ষমাণ অভিযোগ মুছে ফেলা যায়',
  'You can only edit your own complaints': 'আপনি শুধু নিজের অভিযোগ সম্পাদনা করতে পারবেন',
  'You can only delete your own complaints': 'আপনি শুধু নিজের অভিযোগ মুছতে পারবেন',
  'A rejection reason is required': 'বাতিলের কারণ লিখুন',
  'Only JPG, PNG or WEBP images are allowed': 'শুধু JPG, PNG বা WEBP ছবি দেওয়া যাবে',
  'The uploaded file is not a valid image': 'আপলোড করা ফাইলটি সঠিক ছবি নয়',
  'Could not upload the image. Please try again.': 'ছবি আপলোড করা যায়নি। আবার চেষ্টা করুন।',
  'Address lookup is unavailable right now': 'ঠিকানা খোঁজার সেবা এখন বন্ধ আছে',

  // ── AI assistant ──
  'Chat started': 'চ্যাট শুরু হয়েছে',
  'Chat history': 'চ্যাটের ইতিহাস',
  'Photo uploaded': 'ছবি আপলোড হয়েছে',
  'Chat session not found': 'চ্যাটটি পাওয়া যায়নি — নতুন চ্যাট শুরু করুন',
  'Message is empty': 'বার্তা খালি',
  'Choose a photo to upload': 'আপলোডের জন্য একটি ছবি বেছে নিন',
  'Please log in to submit your complaint': 'অভিযোগ জমা দিতে লগইন করুন',
  'Nothing to submit yet': 'জমা দেওয়ার মতো তথ্য এখনো নেই',
  'Your complaint is already being submitted': 'আপনার অভিযোগ জমা হচ্ছে, একটু অপেক্ষা করুন',
  'Complaint already submitted from this chat': 'এই চ্যাট থেকে অভিযোগ আগেই জমা হয়েছে',
  'The assistant is not available right now': 'সহায়ক এই মুহূর্তে চালু নেই',
  'This chat has reached its message limit. Start a new chat or use the report form.':
    'এই চ্যাটের বার্তার সীমা শেষ। নতুন চ্যাট শুরু করুন বা ফর্ম দিয়ে রিপোর্ট করুন।',
  'Too many chat messages. Please try again in an hour or use the report form.':
    'অনেক বেশি বার্তা পাঠানো হয়েছে। এক ঘণ্টা পরে চেষ্টা করুন বা ফর্ম দিয়ে রিপোর্ট করুন।',
  'Too many new chats. Please try again later.': 'অনেকগুলো নতুন চ্যাট খোলা হয়েছে। কিছুক্ষণ পরে চেষ্টা করুন।',

  // ── Admin ──
  'User banned': 'ব্যবহারকারীকে নিষিদ্ধ করা হয়েছে',
  'User unbanned': 'ব্যবহারকারীকে সক্রিয় করা হয়েছে',
  'User not found': 'ব্যবহারকারী পাওয়া যায়নি',
  'You cannot ban yourself': 'আপনি নিজেকে নিষিদ্ধ করতে পারবেন না',
  'You cannot change your own role': 'আপনি নিজের ভূমিকা পরিবর্তন করতে পারবেন না',
};

const ROLE_BN: Readonly<Record<string, string>> = { ADMIN: 'প্রশাসক', CITIZEN: 'নাগরিক' };
const toBnDigits = (s: string) => s.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

/** Messages that carry a value (counts, roles) and therefore need a pattern. */
const PATTERNS_BN: ReadonlyArray<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^(\d+) complaint\(s\) updated$/, (m) => `${toBnDigits(m[1])}টি অভিযোগ আপডেট হয়েছে`],
  [/^Role changed to (ADMIN|CITIZEN)$/, (m) => `ভূমিকা পরিবর্তন করে ${ROLE_BN[m[1]]} করা হয়েছে`],
];

/** Translate an API message for the given language (only "bn" needs work). */
export function localizeApiMessage(message: string, lang: string): string {
  if (lang !== 'bn' || !message) return message;
  const exact = API_MESSAGES_BN[message];
  if (exact) return exact;
  for (const [re, build] of PATTERNS_BN) {
    const m = message.match(re);
    if (m) return build(m);
  }
  return message;
}
