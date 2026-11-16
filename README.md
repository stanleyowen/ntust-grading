# NTUST 同儕互評系統

A peer grading system for NTUST built with **Next.js**, **Firebase**, and **Tailwind CSS**.

## Features

- **Student auth** — register & login using student ID; only students on the teacher-approved list can sign up
- **Grading form** — grade peers on 5 criteria for midterm or final report
- **Admin panel** — teacher adds/removes students and views all submitted grades
- **Clean UI** — simple, modern, responsive design

---

## Setup Guide

### 1. Firebase Project

1. Go to [Firebase Console](https://console.firebase.google.com/) → create a new project
2. Enable **Authentication → Email/Password**
3. Enable **Firestore Database** in **production mode** (never test mode: the database is reachable directly with the public web API key)
4. Create a **Web App** and copy the config

### 2. Environment Variables

```bash
cp .env.local.example .env.local
```

Fill in the Firebase config values in `.env.local`.

### 3. Create the Admin/Teacher Accounts

1. Create the teacher's account yourself in the Firebase console → **Authentication → Users → Add user**, and give the teacher the password (they can change it via "forgot password"). Do **not** rely on the teacher self-registering: email ownership is not verified, so anyone who registers the teacher's address first would own that account.
2. If the account already existed, confirm with the teacher that they created it (and when) before trusting its UID; if in doubt, delete it and recreate it as in step 1.
3. Copy the account's **User UID** and create a Firestore document `admins/<that UID>` (any content, e.g. `{ email: "..." }`)

Admin rights come **only** from `admins/{uid}`, never from the email address. Email/password sign-up does not prove mailbox ownership, so an email-based check would let whoever registers an admin address first become admin.

### 4. Add Students (Admin Panel)

Once logged in as admin → go to `/admin` → **學生名單** tab:

- Add one by one, or bulk import (format: `學號 姓名` one per line)
- Example: `B1234567 張小明`

Students then go to `/register`, enter their NTUST email (`學號@mail.ntust.edu.tw`) and set a password — the system looks up their name from the student list automatically.

### 5. Firestore Security Rules

The app has no backend, so [`firestore.rules`](firestore.rules) is the **only** security boundary. Every client-side check can be bypassed. Deploy the rules whenever they change:

```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules --project <your-project-id>
```

The rules enforce: roster-only registration bound to the account email, one grade per grader/target/stage, the grader's ID taken from the auth token, score ranges and totals, stage open/closed, and admin-only access to grades and the roster.

To require email verification, set `requireVerifiedEmail()` to `true` in `firestore.rules`.

Run the rules regression tests (Firestore emulator, needs Java 17+) before every deploy:

```bash
npm run test:rules
```

---

## Running Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## Deploy

Deploy to [Vercel](https://vercel.com) — add all `NEXT_PUBLIC_*` env vars in project settings.

## Project Structure

```
src/
├── app/
│   ├── (auth)/
│   │   ├── login/page.tsx       # Login page
│   │   └── register/page.tsx    # Registration page
│   ├── grade/page.tsx           # Grading form (auth required)
│   ├── admin/page.tsx           # Teacher admin panel
│   └── page.tsx                 # Redirects based on auth state
├── components/Header.tsx
├── contexts/AuthContext.tsx
└── lib/
    ├── firebase.ts
    ├── types.ts
    └── utils.ts
```

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
