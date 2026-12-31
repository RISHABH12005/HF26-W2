/** The current providers expose text chat only in this app. A model name is
 * not proof of image/video generation support. Don't pretend to create media. */
export function requestedMedia(text:string):"image"|"video"|undefined{
  const t=text.trim();
  if(/\b(?:code|script|prompt|tutorial|instructions|explain|how to|how do|algorithm|diagram|flowchart)\b/i.test(t))return;
  const m=t.match(/^(?:please\s+)?(?:can you\s+)?(?:generate|create|make|draw|render)\s+(?:me\s+)?(?:(?:an?|the|some|one|new|short)\s+){0,2}(image|picture|photo|illustration|video|clip)\b/i);
  if(m)return /video|clip/i.test(m[1])?"video":"image";
  if(/^(?:एक\s+)?(?:इमेज|चित्र|फोटो|तस्वीर)\s+(?:बनाओ|बनाना|बनाइए|जनरेट)/i.test(t))return "image";
  if(/^(?:एक\s+)?वीडियो\s+(?:बनाओ|बनाना|बनाइए|जनरेट)/i.test(t))return "video";
}
