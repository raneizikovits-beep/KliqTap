// client/src/constants/sheetConfig.js
import * as Data from './data';

// [ARCH FIX] getSettingsItems() removed — confirmed 100% dead code via full
// call-chain trace:
//   • SettingsScreen.js (V6.0) is entirely self-contained — every row (incl.
//     Logout) is handled internally now. It calls onNavigate exactly once in
//     the whole file, for { actionType: 'openVibeCheck' }. Nothing else ever
//     reaches AppModals.js's handleSettingsNav.
//   • The one remaining fallback in handleSettingsNav that used to route here
//     (source: 'SettingsGeneric') sent it to <ThirdSheet>, which has no
//     'SettingsGeneric'/getSettingsItems awareness at all — it would have
//     rendered a blank screen (just `sheet.items || []`) even if reached.
//   • Nothing anywhere calls setSecondSheet({source:'SettingsGeneric'}), so
//     SecondSheet's own (correctly-written) getSettingsItems() branch in
//     SheetModals.js was equally unreachable.
// This function contained a latent bug (the 'fifth' routing collapsed
// 'fifth:DataExport' and 'fifth:Logout' into the same destination) that
// never affected real users because nothing could reach it. Removed at the
// root along with its unreachable call sites in AppRoot.js, AppModals.js,
// and SheetModals.js, rather than patched in place.

// --- Search Items Generator ---
export const getSearchItems = (currentTab) => {
    let items = [];
    if (currentTab === "Support") { 
        items.push({ type: 'header', title: 'Support Resources' }); 
        items.push({ type: 'item', icon: '🧠', title: 'Find Peer Support', body: 'Groups and 1-on-1 matches', next: 'third' }); 
        items.push({ type: 'item', icon: '🧑‍⚕️', title: 'Find Counselors', body: 'Professional mental health resources', next: 'third' }); 
    } 
    else if (currentTab === "Explore" || currentTab === "Home") { 
        items.push({ type: 'header', title: 'Explore Community' }); 
        items.push({ type: 'item', icon: '🧭', title: 'Search Hobbies & Interests', body: 'Filter by category, size, and activity', next: 'third' }); 
        items.push({ type: 'item', icon: '📍', title: 'Search Nearby Groups', body: 'Find local meetups', next: 'third' }); 
    }
    items.push({ type: 'header', title: 'Find Content & Users' }); 
    items.push({ type: 'item', icon: '🔎', title: 'Global Search', body: 'Groups, people, posts, messages', next: 'third' }); 
    items.push({ type: 'item', icon: '👥', title: 'Search People & Users', body: 'Find friends and interesting profiles', next: 'third' }); 
    items.push({ type: 'item', icon: '🧩', title: 'Advanced Filters', body: 'Filter by mood, purpose, distance', next: 'third' }); 
    items.push({ type: 'header', title: 'Saved' }); 
    items.push({ type: 'item', icon: '⭐', title: 'Saved Searches', body: 'Re-run your favorite filters', next: 'fifth' }); 
    return items;
  };
  
// --- Icon Grid Generator ---
export const getIconGrid = (src) => {
    if (src === "SupportPeers") { 
        return [
            { i: "🗣️", t: "Join a Talk Circle", body: "Join an open, moderated group chat.", next: "third" }, 
            { i: "🎧", t: "Listen-in Room", body: "Listen anonymously to a support session.", next: "third" }, 
            { i: "🤝", t: "Find a Peer", body: "AI match with a 1-on-1 peer.", next: "fourth" }, 
            { i: "📅", t: "Scheduled Sessions", body: "See all upcoming peer-led events.", next: "fourth" }, 
            { i: "🛡️", t: "Moderation", body: "Learn about our safety and training.", next: "fifth" }
        ]; 
    }
    if (src === "SupportTools") { 
        return [
            { i: "🌬️", t: "Breathing Exercise", body: "Start a 3-minute guided breathing session.", next: "third" }, 
            { i: "✍️", t: "Guided Journal", body: "AI prompts for journaling your thoughts.", next: "third" }, 
            { i: "🧘", t: "Grounding", body: "5-4-3-2-1 technique for mindfulness.", next: "fourth" }, 
            { i: "🎵", t: "Calm Audio", body: "Listen to rain, waves, or white noise.", next: "fourth" }, 
            { i: "🏃", t: "Movement", body: "Quick 5-minute stretch guide.", next: 'fifth' }
        ]; 
    }
    return [
        { i: "ℹ️", t: Data.ABOUT_TITLE, body: Data.ABOUT_BODY, next: "third" }, 
        { i: "📋", t: "Shortcuts", body: "Handy links for this section.", next: "third" }
    ];
};

// --- Messages Generator ---
export const getAllMessages = () => {
    const all = [
        ...(Array.isArray(Data.DEMO_MESSAGES) ? Data.DEMO_MESSAGES : []), 
        ...(Array.isArray(Data.DEMO_VOICE_NOTES) ? Data.DEMO_VOICE_NOTES : []), 
        ...(Array.isArray(Data.DEMO_CALL_LOG) ? Data.DEMO_CALL_LOG : [])
    ];

    // [FIX] Safer sort that handles BOTH ISO timestamps and "10:20 AM" strings.
    // Previous logic: `a.time.localeCompare(b.time)` would alphabetize ISO dates
    // backwards and crash if `a.time` was undefined.
    return all.sort((a, b) => {
        const ta = a?.time || '';
        const tb = b?.time || '';
        // If both look like ISO timestamps, sort by Date
        const dateA = Date.parse(ta);
        const dateB = Date.parse(tb);
        if (!isNaN(dateA) && !isNaN(dateB)) return dateB - dateA; // newest first
        // Fallback to string compare
        return String(tb).localeCompare(String(ta));
    });
};