import { readLocalItems, writeLocalItems } from './storage.js';

const STORAGE_KEY = 'poppy.messages';
const CHECK_KEY = 'poppy.messages.lastChecked';

function generateId(prefix = 'msg') {
  const random = globalThis.crypto?.randomUUID?.();
  return prefix + '-' + (random || (Date.now() + '-' + Math.random().toString(36).slice(2, 7)));
}

const DEFAULT_CONVERSATIONS = []

export function getStoredConversations() {
  const items = readLocalItems(STORAGE_KEY);
  if (Array.isArray(items) && items.length > 0) {
    return items;
  }
  writeLocalItems(STORAGE_KEY, DEFAULT_CONVERSATIONS);
  return DEFAULT_CONVERSATIONS;
}

export function saveStoredConversations(conversations) {
  writeLocalItems(STORAGE_KEY, conversations);
  return conversations;
}

export function getLastChecked() {
  try {
    return window.localStorage.getItem(CHECK_KEY) || new Date().toISOString();
  } catch {
    return new Date().toISOString();
  }
}

export function saveLastChecked(timestamp = new Date().toISOString()) {
  try {
    window.localStorage.setItem(CHECK_KEY, timestamp);
  } catch {
    /* ignore */
  }
  return timestamp;
}

export function createConversation({ recipient, handle, channel = 'Direct', text }) {
  const trimmedRecipient = String(recipient || '').trim();
  const trimmedText = String(text || '').trim();
  if (!trimmedRecipient) throw new Error('Recipient name is required.');
  if (!trimmedText) throw new Error('Message text cannot be empty.');

  const conversations = getStoredConversations();
  const initials = trimmedRecipient
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'DM';

  const channelType = channel.toLowerCase().includes('direct') ? 'direct' : 'social';
  const now = new Date().toISOString();

  const newConv = {
    id: generateId('conv'),
    recipient: trimmedRecipient,
    handle: handle ? (handle.startsWith('@') ? handle : '@' + handle) : '@' + trimmedRecipient.toLowerCase().replace(/\s+/g, ''),
    channel,
    channelType,
    avatar: initials,
    unread: false,
    updatedAt: now,
    messages: [
      {
        id: generateId('msg'),
        sender: 'me',
        text: trimmedText,
        timestamp: now,
        status: 'sent',
      },
    ],
  };

  const updated = [newConv, ...conversations];
  saveStoredConversations(updated);
  return newConv;
}

export function sendReply({ conversationId, text }) {
  const trimmedText = String(text || '').trim();
  if (!trimmedText) throw new Error('Reply text cannot be empty.');

  const conversations = getStoredConversations();
  const index = conversations.findIndex((conv) => conv.id === conversationId);
  if (index === -1) throw new Error('Conversation not found.');

  const target = conversations[index];
  const now = new Date().toISOString();

  const newMsg = {
    id: generateId('msg'),
    sender: 'me',
    text: trimmedText,
    timestamp: now,
    status: 'sent',
  };

  const updatedTarget = {
    ...target,
    unread: false,
    updatedAt: now,
    messages: [...target.messages, newMsg],
  };

  const updated = [
    updatedTarget,
    ...conversations.filter((c) => c.id !== conversationId),
  ];

  saveStoredConversations(updated);
  return { conversation: updatedTarget, message: newMsg };
}

export function markAsRead(conversationId, unreadStatus = false) {
  const conversations = getStoredConversations();
  const updated = conversations.map((conv) => {
    if (conv.id !== conversationId) return conv;
    return {
      ...conv,
      unread: unreadStatus,
      messages: conv.messages.map((m) => (m.sender === 'them' ? { ...m, status: unreadStatus ? 'unread' : 'read' } : m)),
    };
  });
  saveStoredConversations(updated);
  return updated.find((c) => c.id === conversationId);
}

export function checkMessages() {
  const now = new Date().toISOString();
  saveLastChecked(now);
  const conversations = getStoredConversations();
  const unreadCount = conversations.filter((c) => c.unread).length;
  return {
    ok: true,
    lastChecked: now,
    unreadCount,
    conversations,
  };
}

export function simulateIncomingMessage(conversationId, customText) {
  const conversations = getStoredConversations();
  const index = conversations.findIndex((conv) => conv.id === conversationId);
  if (index === -1) throw new Error('Conversation not found.');

  const target = conversations[index];
  const now = new Date().toISOString();

  const replies = [
    'Thanks for the quick response! That clarifies it completely.',
    'Sounds great! Could you also share a link or guide?',
    'Appreciate your help. We will test this out in our workflow.',
    'Understood, thank you! Have a great week ahead.',
    'Awesome, thanks! Looking forward to the next update.',
  ];

  const text = customText || replies[Math.floor(Math.random() * replies.length)];

  const incomingMsg = {
    id: generateId('msg'),
    sender: 'them',
    text,
    timestamp: now,
    status: 'unread',
  };

  const updatedTarget = {
    ...target,
    unread: true,
    updatedAt: now,
    messages: [...target.messages, incomingMsg],
  };

  const updated = [
    updatedTarget,
    ...conversations.filter((c) => c.id !== conversationId),
  ];

  saveStoredConversations(updated);
  return { conversation: updatedTarget, message: incomingMsg };
}
