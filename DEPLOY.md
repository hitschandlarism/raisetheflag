# Hosting without a billing account

Use Render's **Free** web service for the Node.js game server and Firebase
Realtime Database's **Spark** plan for persistent match and leaderboard data.
The app must run as a server because multiplayer matchmaking uses WebSockets;
Firebase Hosting alone cannot run it.

Free hosting is not guaranteed always-on: Render may spin down an idle service,
so the first player after inactivity can see a cold start. Firebase's free
database has usage and storage limits. Choose only plans clearly marked Free.
If Render asks you to provide billing details, stop rather than selecting a
paid plan.

## 1. Create the Firebase database

1. Create a Firebase project and keep it on the **Spark** plan. Create a
   Realtime Database and copy its database URL.
2. In Realtime Database **Rules**, publish the contents of
   [`database.rules.json`](database.rules.json). The game server uses the
   Admin SDK; browser clients should not have direct database access.
3. In Firebase project settings, open **Service accounts** and generate a
   private key. Keep the downloaded JSON private. Do not commit it or paste it
   into chat.

## 2. Deploy the game on Render

1. Create a Render account, choose **New > Web Service**, and connect this
   GitHub repository. Select the **Node** environment and the **Free** instance
   type.
2. Use these commands:

   - Build: `npm ci && npm run build`
   - Start: `npm start`

3. In the service's **Environment** settings, add:

   - `FIREBASE_PROJECT_ID`: your Firebase project ID
   - `FIREBASE_DATABASE_URL`: the database URL copied above
   - `FIREBASE_SERVICE_ACCOUNT`: the full contents of the downloaded service
     account JSON file; keep this value secret
   - `DOWNLOADABLES_KEY`: optional private key for the downloads page

4. Deploy. The public service URL is the game URL. Check
   `https://YOUR-SERVICE.onrender.com/api/health` after it finishes deploying.

Render supplies the port automatically. Firebase credentials stay on the
server, and match results are written to Realtime Database so leaderboard data
survives Render restarts and redeploys.

## Limits to keep in mind

Render's free service can sleep when idle and cold-start on the next visit.
Online players and matches are held in that server process, so the service is
configured for one instance; avoid scaling it to multiple instances. A Render
restart disconnects active games, but saved leaderboard and match history
remain in Firebase. Free-plan limits can change, so confirm the current plan
details before deploying.

## Local development

Without `FIREBASE_DATABASE_URL`, local development continues to use the
existing files under `DATA_DIR`. For local Firebase testing, authenticate with
Google Application Default Credentials or set `FIREBASE_SERVICE_ACCOUNT` in
your local environment. Never commit a service-account key.
