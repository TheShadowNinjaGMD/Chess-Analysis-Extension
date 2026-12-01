// All features are included in this build. These exports remain as compatibility
// names for existing pages so no feature checks need special license state.
import { CONFIG } from './config.js';

export const FEATURES = {};
export const proTag = '';
export const isUnpacked = () => false;
export const hasLicense = () => true;
export const trialActive = () => false;
export const trialUsed = () => true;
export const trialDaysLeft = () => 0;
export const previewFree = () => false;
export const isPro = () => true;
export const hasProAccess = () => true;

export async function loadPro() { return { status: 'active' }; }
export async function setPreviewFree() {}
export async function startTrial() { return true; }
export async function activate() { return { ok: true }; }
export async function revalidate() {}
export async function deactivate() {}
export function onProChange() {}
export function openPaywall() {}
export function lockSection() {}
export async function nudge() {}
