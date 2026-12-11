/**
 * Aditya University Student Photo Utility
 * 
 * Provides direct resolution to official Aditya University student photos via:
 * https://backend.digitalservices.adityauniversity.in/api/proxy/student-photo/{ROLL_NO}
 * 
 * Includes deterministic color hashing and initials generation for seamless
 * and graceful fallback when images are loading or absent.
 */

export function cleanRollNumber(rollNo?: string | null): string {
  if (!rollNo) return '';
  return rollNo.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function getStudentPhotoUrl(rollNo?: string | null): string {
  const clean = cleanRollNumber(rollNo);
  if (!clean) return '';
  return `/api/proxy/student-photo/${clean}`;
}

export function getStudentDirectPhotoUrl(rollNo?: string | null): string {
  const clean = cleanRollNumber(rollNo);
  if (!clean) return '';
  return `https://backend.digitalservices.adityauniversity.in/api/proxy/student-photo/${clean}`;
}

export function getStudentInitials(name?: string | null, rollNo?: string | null): string {
  if (name && name.trim()) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    if (parts.length === 1 && parts[0].length >= 2) {
      return parts[0].substring(0, 2).toUpperCase();
    }
    if (parts.length === 1) {
      return parts[0][0].toUpperCase();
    }
  }
  const clean = cleanRollNumber(rollNo);
  if (clean.length >= 2) {
    return clean.slice(-2);
  }
  return clean || 'ST';
}

const AVATAR_GRADIENTS = [
  'from-[#03519B] to-[#111822] text-[#F0F3F4]',
  'from-[#F47025] to-[#111822] text-[#F0F3F4]',
  'from-[#0464BC] to-[#1C242F] text-[#F0F3F4]',
  'from-[#282F3A] to-[#111822] text-[#F0F3F4]',
  'from-[#39C0FA] to-[#03519B] text-[#101214]',
  'from-[#F8B81F] to-[#F47025] text-[#101214]'
];

export function getAvatarGradient(identifier?: string | null): string {
  if (!identifier) return AVATAR_GRADIENTS[0];
  let hash = 0;
  for (let i = 0; i < identifier.length; i++) {
    hash = (hash << 5) - hash + identifier.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % AVATAR_GRADIENTS.length;
  return AVATAR_GRADIENTS[index];
}
