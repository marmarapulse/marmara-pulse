# Marmara Pulse — rebuild preview

This branch contains an isolated rebuild preview. It is not deployed to the production Render services.

## What's included

- Recent AFAD + EMSC event catalogue endpoint: `GET /catalog?hours=24`.
- Dashboard time-window selector for the last 1, 6, 12 or 24 hours.
- SeedLink v4 vertical-channel selector corrected to match the complete FDSN source identifier pattern.
- Standalone synthetic seismology laboratory at `/laboratory.html`.
- Opt-in tablet motion sensor prototype at `/sensor.html`.
- Google Identity Services sign-in UI and signed, HttpOnly profile session cookie.
- Node.js test workflow and deterministic simulation tests.

## Required runtime

- Node.js 18 or later
- `npm install`
- `npm start`

## Optional Google sign-in configuration

Set these environment variables in the Render service:

- `GOOGLE_CLIENT_ID`: OAuth 2.0 Web client ID from Google Cloud Console. Add the deployed origin to Authorized JavaScript origins.
- `SESSION_SECRET`: a unique random secret of at least 32 characters. Do not commit it or share it.

The backend verifies the Google ID token audience and verified email, then issues a seven-day signed HttpOnly cookie with SameSite=Lax. The cookie is Secure when the request is served over HTTPS. This is a profile sign-in only; it does not yet create persistent user records or authorize sensitive actions.

## Data integrity rules

- The event catalogue is not a waveform feed.
- FDSN archive polling is delayed archive access and must never be labelled as a live SeedLink stream.
- The 5-second metric is calculated from the actual last sample timestamp, not receipt time or a fabricated timestamp.
- A browser device accelerometer is an experimental motion trigger, not a calibrated seismometer.
- The synthetic laboratory output is never used by the live station engine or public warning path.
- Operational public warnings remain disabled until P-phase picking, event location, multi-station validation and independent evaluation are implemented and validated.

## Simulation model limits

The laboratory uses a deterministic teaching model with constant velocities (Vp=6.0 km/s, Vs=3.5 km/s), simple damped pulses and seeded noise. It does not model a layered crust, attenuation law, station response, site effects, rupture directivity or real earthquake source physics. It is for education and software testing only.

## Deployment status

Do not merge or deploy this branch until the automated test suite, server route checks, SeedLink live packet validation, Google OAuth configuration and Render repository connection have been verified.
