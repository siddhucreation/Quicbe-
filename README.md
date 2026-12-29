# QuicBe Merchant (Expo — Android, iOS & Web)

Modern, responsive merchant partner app for **QuicBe** (`com.quicbe.merchant`), built purely in JavaScript (`.js`, no TypeScript) using Expo Snack-compatible packages and backed directly by live Supabase tables.

## Folder Structure

```
quicbe-merchant-expo/
├── App.js
├── app.json
├── package.json
├── .env.example
├── assets/
│   ├── logo.png
│   ├── icon.png
│   ├── adaptive-icon.png
│   └── splash-icon.png
├── config/
│   └── supabase.js
├── theme/
│   └── colors.js
├── utils/
│   └── format.js
├── components/
│   ├── AppLayout.js
│   ├── BrandLogo.js
│   ├── CancelOrderModal.js
│   ├── ConfirmModal.js
│   ├── EmptyState.js
│   ├── ErrorNotice.js
│   ├── FormField.js
│   ├── OptionPicker.js
│   ├── ProductModal.js
│   ├── StatCard.js
│   ├── StatusPill.js
│   └── VerificationBanner.js
└── screens/
    ├── LoginScreen.js
    ├── OnboardingScreen.js
    ├── DashboardScreen.js
    ├── OrdersScreen.js
    ├── ProductsScreen.js
    └── AccountScreen.js
```

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your Supabase URL and Anon/Publishable key:
   ```bash
   EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_ANON_OR_PUBLISHABLE_KEY
   ```
3. Run locally:
   ```bash
   npx expo start
   ```
   Press `w` for Web, `a` for Android, or `i` for iOS.

## Notes for Expo Snack & EAS

- **Snack:** Upload the `.js` files and `assets/logo.png`, add `@supabase/supabase-js`, `@react-native-async-storage/async-storage`, and `@expo/vector-icons`, and set `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` (or supply them in `config/supabase.js` only inside your private Snack copy).
- **EAS Build:** `app.json` is already configured with `android.package: "com.quicbe.merchant"` and `ios.bundleIdentifier: "com.quicbe.merchant"`. Set the two `EXPO_PUBLIC_*` environment variables in your EAS project dashboard before building.
- **Security:** Never place a Supabase `service_role` key inside the client app. All reads/writes rely on authenticated sessions and Row Level Security (RLS).

## Supabase Tables Used

- `public.merchants`
- `public.service_zones`
- `public.categories`
- `public.products`
- `public.printing_centres`
- `public.orders` (with Realtime subscription filtered by `merchant_id`)
- `public.order_items`
- `public.printing_requests`
- `public.merchant_payouts`
- Storage bucket: `printing-documents` (signed URL download, 300s expiry)
