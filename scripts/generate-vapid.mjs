#!/usr/bin/env node
/**
 * Generate a VAPID key pair for Web Push (feature 4).
 *
 *   npm run vapid
 *
 * Copy the two values into .env.local as NEXT_PUBLIC_VAPID_PUBLIC_KEY and
 * VAPID_PRIVATE_KEY. The private key never leaves your machine.
 */
import webpush from 'web-push';

const keys = webpush.generateVAPIDKeys();

console.log('Add these to .env.local:\n');
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('VAPID_SUBJECT=mailto:you@example.com');
