// client/src/store/social.service.js
// ⭐️ V3.1 PRODUCTION: Added Share tracking + Centralized media helper + URLSearchParams ⭐️
//
// שינויים מ-V3.0:
//   • fetchPostShares — משיכת רשימת המשתפים מהשרת
//   • trackPostShare — רישום שיתוף במסד הנתונים

import { Platform } from 'react-native';
import { fetchAPI } from './api';
import { describeFileFromUri } from './mimeUtils';

// ====================================================
// --- SHARED HELPER (exported for other services) ---
// ====================================================

/**
 * Appends a media file to FormData in a platform-aware way.
 */
export async function appendMediaToFormData(formData, fieldName, uri, fallback = 'upload.jpg') {
    const { filename, type } = describeFileFromUri(uri, fallback);

    if (Platform.OS === 'web') {
        const response = await fetch(uri);
        if (!response.ok) {
            throw new Error(`Failed to read local media (status ${response.status})`);
        }
        const blob = await response.blob();
        const finalType = blob.type || type || 'application/octet-stream';
        const ext = finalType.includes('/') ? finalType.split('/')[1].split(';')[0] : 'bin';
        formData.append(fieldName, blob, filename || `upload.${ext}`);
    } else {
        formData.append(fieldName, { uri, name: filename, type });
    }
}

// ====================================================
// --- POSTS ACTIONS ---
// ====================================================

export async function fetchPostsFeed(limit = 20, cursor = null) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.append('cursor', cursor);
    return fetchAPI(`/posts?${params.toString()}`);
}

export async function likePost(postId, vibe = null) {
    const options = { method: 'POST' };
    if (vibe) {
        options.body = JSON.stringify({ vibe });
    }
    return fetchAPI(`/posts/${postId}/like`, options);
}

export async function unlikePost(postId) {
    return fetchAPI(`/posts/${postId}/unlike`, { method: 'POST' });
}

// ⭐️ הפונקציה החדשה למשיכת רשימת השיתופים ⭐️
export async function fetchPostShares(postId) {
    return fetchAPI(`/posts/${postId}/shares`);
}

// ⭐️ [FIX] היו חסרות לגמרי — socialSlice.toggleCommentLike קרא להן אבל הן
// מעולם לא היו קיימות כאן, אז כל לייק על תגובה זרק שגיאה בשקט (נבלעה ע"י
// catch ריק) ומעולם לא הגיע לשרת. הנתיב נבנה לפי אותו pattern בדיוק כמו
// likePost/unlikePost למעלה, על גבי צורת ה-URL /posts/comment/:id שכבר
// משמשת את editComment/deleteComment למטה — כדאי לוודא מול ה-controller
// בשרת שזה אכן הנתיב הנכון.
export async function likeComment(commentId, vibe = null) {
    const options = { method: 'POST' };
    if (vibe) {
        options.body = JSON.stringify({ vibe });
    }
    return fetchAPI(`/posts/comment/${commentId}/like`, options);
}

export async function unlikeComment(commentId) {
    return fetchAPI(`/posts/comment/${commentId}/unlike`, { method: 'POST' });
}

// ⭐️ הפונקציה החדשה לרישום שיתוף ⭐️
export async function trackPostShare(postId) {
    return fetchAPI(`/posts/${postId}/share`, { method: 'POST' });
}

export async function createPost(text, groupId = null, imageUri = null, originalPostId = null) {
    if (!imageUri) {
        const payload = { text: text || '', groupId, imageUrl: null };
        if (originalPostId) payload.originalPostId = String(originalPostId);

        return fetchAPI('/posts', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    }

    const formData = new FormData();
    formData.append('text', text || '');
    if (groupId) formData.append('groupId', String(groupId));
    if (originalPostId) formData.append('originalPostId', String(originalPostId));

    await appendMediaToFormData(formData, 'image', imageUri, 'post_upload.jpg');

    return fetchAPI('/posts', { method: 'POST', body: formData });
}

export async function deletePost(postId) {
    return fetchAPI(`/posts/${postId}`, { method: 'DELETE' });
}

export async function editPost(postId, newText, newImageUri = null, shouldDeleteImage = false) {
    // ⭐️ התיקון: אם יש תמונה חדשה, חייבים לשלוח דרך FormData ולא ב-JSON רגיל
    if (newImageUri) {
        const formData = new FormData();
        formData.append('text', newText || '');
        if (shouldDeleteImage) formData.append('deleteImage', 'true');
        
        await appendMediaToFormData(formData, 'file', newImageUri);

        return fetchAPI(`/posts/${postId}`, {
            method: 'PATCH',
            body: formData, // ה-fetchAPI שלנו מספיק חכם לזהות FormData ולא לדרוש Content-Type
        });
    } else {
        // אם אין תמונה חדשה, שולחים JSON כרגיל (הרבה יותר קל ומהיר לשרת)
        const body = { text: newText };
        if (shouldDeleteImage) body.deleteImage = true;
        return fetchAPI(`/posts/${postId}`, {
            method: 'PATCH',
            body: JSON.stringify(body),
        });
    }
}

// ====================================================
// --- GROUPS ACTIONS ---
// ====================================================

export async function fetchPublicGroups() {
    return fetchAPI('/groups');
}

export async function fetchGroupPosts(groupId) {
    return fetchAPI(`/groups/${groupId}/feed`);
}

export async function fetchGroupDetails(groupId) {
    return fetchAPI(`/groups/${groupId}`);
}

export async function createGroup(groupData) {
    return fetchAPI('/groups', {
        method: 'POST',
        body: JSON.stringify(groupData),
    });
}

export async function updateGroup(groupId, updates) {
    const formData = new FormData();
    ['name', 'description', 'privacy', 'category'].forEach(key => {
        if (updates[key] != null) formData.append(key, String(updates[key]));
    });
    if (updates.imageUri) {
        await appendMediaToFormData(formData, 'image', updates.imageUri, 'group_img.jpg');
    }
    return fetchAPI(`/groups/${groupId}`, { method: 'PATCH', body: formData });
}

export async function deleteGroup(groupId) {
    return fetchAPI(`/groups/${groupId}`, { method: 'DELETE' });
}

export async function joinGroup(groupId) {
    return fetchAPI(`/groups/${groupId}/join`, { method: 'POST' });
}

export async function leaveGroup(groupId) {
    return fetchAPI(`/groups/${groupId}/leave`, { method: 'DELETE' });
}

// ====================================================
// --- SEARCH ACTIONS ---
// ====================================================

export async function searchGlobal(query) {
    if (!query || query.length < 2) return { users: [], groups: [], posts: [] };
    const params = new URLSearchParams({ q: query });
    return fetchAPI(`/search?${params.toString()}`);
}

// ====================================================
// --- COMMENT ACTIONS ---
// ====================================================

// ⭐️ [FIX] נוסף replyToId (4ה פרמטר) — socialSlice.createComment כבר שלח אותו
// כפרמטר רביעי, אבל כאן זה היה מוגדר עם 3 פרמטרים בלבד, אז ה-replyToId
// פשוט נזרק בשקט ולא הגיע לשרת אף פעם. תגובות "reply" הוצגו נכון ב-UI
// (אופטימית, מקומית) אבל אחרי רענון מהשרת קשר ה-reply היה נעלם.
export async function addComment(postId, text, imageUri = null, replyToId = null) {
    if (!imageUri) {
        const body = { text: text || '' };
        if (replyToId) body.replyToId = String(replyToId);
        return fetchAPI(`/posts/${postId}/comment`, {
            method: 'POST',
            body: JSON.stringify(body),
        });
    }

    const formData = new FormData();
    if (text) formData.append('text', text);
    if (replyToId) formData.append('replyToId', String(replyToId));
    await appendMediaToFormData(formData, 'image', imageUri, 'comment.jpg');
    return fetchAPI(`/posts/${postId}/comment`, { method: 'POST', body: formData });
}

export async function deleteComment(commentId) {
    return fetchAPI(`/posts/comment/${commentId}`, { method: 'DELETE' });
}

export async function editComment(commentId, newText) {
    return fetchAPI(`/posts/comment/${commentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ text: newText }),
    });
}

// ====================================================
// --- NOTIFICATIONS ---
// ====================================================

export async function fetchNotifications() {
    return fetchAPI('/notifications');
}

export async function markAllNotificationsAsRead() {
    return fetchAPI('/notifications/read/all', { method: 'PATCH' });
}

// ====================================================
// --- SUPPORT TICKETS ---
// ====================================================

export async function fetchMyTickets() {
    return fetchAPI('/support/my-tickets');
}

export async function createTicket(subject, message, category = 'General') {
    return fetchAPI('/support/ticket', {
        method: 'POST',
        body: JSON.stringify({ subject, message, category }),
    });
}

// ====================================================
// --- USER FOLLOW ---
// ====================================================

export async function toggleFollow(userId) {
    return fetchAPI(`/users/${userId}/follow`, { method: 'POST' });
}

// ====================================================
// --- COMMUNITY VIBE ---
// ====================================================

export async function fetchCommunityVibe() {
    return fetchAPI('/kliq-king/vibe');
}