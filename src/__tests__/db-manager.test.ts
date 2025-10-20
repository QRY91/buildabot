import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { DatabaseManager } from '../db/manager';
import { promises as fs } from 'fs';
import * as path from 'path';

const TEST_DB_PATH = path.join(__dirname, '../../test-temp/test.db');

describe('DatabaseManager', () => {
  let db: DatabaseManager;

  beforeEach(async () => {
    // Ensure test directory exists
    await fs.mkdir(path.dirname(TEST_DB_PATH), { recursive: true });

    // Create fresh database for each test
    db = new DatabaseManager(TEST_DB_PATH);
    await db.initialize();
  });

  afterEach(async () => {
    // Close database connection
    await db.close();

    // Clean up test database
    try {
      await fs.unlink(TEST_DB_PATH);
    } catch {
      // Ignore if file doesn't exist
    }
  });

  describe('Conversation Management', () => {
    it('should create a new conversation', async () => {
      const conversation = await db.createConversation('Test Conversation');

      expect(conversation).toBeDefined();
      expect(conversation.id).toBeDefined();
      expect(conversation.title).toBe('Test Conversation');
      expect(conversation.created_at).toBeDefined();
      expect(conversation.updated_at).toBeDefined();
    });

    it('should retrieve a conversation by id', async () => {
      const created = await db.createConversation('Original Title');
      const retrieved = await db.getConversation(created.id);

      expect(retrieved).toBeDefined();
      expect(retrieved?.id).toBe(created.id);
      expect(retrieved?.title).toBe('Original Title');
    });

    it('should return null for non-existent conversation', async () => {
      const result = await db.getConversation('non-existent-id');
      expect(result).toBeNull();
    });

    it('should list all conversations', async () => {
      await db.createConversation('Conversation 1');
      await db.createConversation('Conversation 2');
      await db.createConversation('Conversation 3');

      const conversations = await db.listConversations();

      expect(conversations).toHaveLength(3);
      expect(conversations.map(c => c.title)).toContain('Conversation 1');
      expect(conversations.map(c => c.title)).toContain('Conversation 2');
      expect(conversations.map(c => c.title)).toContain('Conversation 3');
    });

    it('should order conversations by updated_at descending', async () => {
      const conv1 = await db.createConversation('First');
      // Wait a bit to ensure different timestamps
      await new Promise(resolve => setTimeout(resolve, 10));
      const conv2 = await db.createConversation('Second');

      const conversations = await db.listConversations();

      // Most recently updated should be first
      expect(conversations[0].id).toBe(conv2.id);
      expect(conversations[1].id).toBe(conv1.id);
    });
  });

  describe('updateConversationTitle', () => {
    it('should update conversation title', async () => {
      const conversation = await db.createConversation('New Chat');

      await db.updateConversationTitle(conversation.id, 'Updated Title');

      const updated = await db.getConversation(conversation.id);
      expect(updated?.title).toBe('Updated Title');
    });

    it('should update the updated_at timestamp', async () => {
      const conversation = await db.createConversation('Original');
      const originalUpdatedAt = conversation.updated_at;

      // Wait to ensure different timestamp
      await new Promise(resolve => setTimeout(resolve, 10));

      await db.updateConversationTitle(conversation.id, 'New Title');

      const updated = await db.getConversation(conversation.id);
      expect(updated?.updated_at).toBeGreaterThan(originalUpdatedAt);
    });

    it('should handle title with special characters', async () => {
      const conversation = await db.createConversation('Test');
      const specialTitle = 'Title with "quotes" and \'apostrophes\' & symbols!';

      await db.updateConversationTitle(conversation.id, specialTitle);

      const updated = await db.getConversation(conversation.id);
      expect(updated?.title).toBe(specialTitle);
    });

    it('should handle long titles', async () => {
      const conversation = await db.createConversation('Short');
      const longTitle = 'a'.repeat(500);

      await db.updateConversationTitle(conversation.id, longTitle);

      const updated = await db.getConversation(conversation.id);
      expect(updated?.title).toBe(longTitle);
    });

    it('should handle empty title', async () => {
      const conversation = await db.createConversation('Original');

      await db.updateConversationTitle(conversation.id, '');

      const updated = await db.getConversation(conversation.id);
      expect(updated?.title).toBe('');
    });

    it('should not affect other conversation properties', async () => {
      const conversation = await db.createConversation('Original');
      const originalId = conversation.id;
      const originalCreatedAt = conversation.created_at;

      await db.updateConversationTitle(conversation.id, 'New Title');

      const updated = await db.getConversation(conversation.id);
      expect(updated?.id).toBe(originalId);
      expect(updated?.created_at).toBe(originalCreatedAt);
    });

    it('should not throw error for non-existent conversation', async () => {
      // Should not throw, just silently do nothing
      await expect(
        db.updateConversationTitle('non-existent-id', 'New Title')
      ).resolves.not.toThrow();
    });
  });

  describe('Draft Conversation Workflow', () => {
    it('should support creating conversation with default title then updating', async () => {
      // Step 1: Create draft conversation with "New Chat" title
      const draft = await db.createConversation('New Chat');
      expect(draft.title).toBe('New Chat');

      // Step 2: User sends first message (simulate)
      const userMessage = 'Write a haiku about coding';

      // Step 3: Update title from first message content
      const newTitle = userMessage.length > 50
        ? userMessage.substring(0, 50) + '...'
        : userMessage;

      await db.updateConversationTitle(draft.id, newTitle);

      // Step 4: Verify title was updated
      const updated = await db.getConversation(draft.id);
      expect(updated?.title).toBe('Write a haiku about coding');
    });

    it('should truncate long first messages for title', async () => {
      const draft = await db.createConversation('New Chat');

      const longMessage = 'This is a very long message that exceeds fifty characters and should be truncated';
      const expectedTitle = longMessage.substring(0, 50) + '...';

      await db.updateConversationTitle(draft.id, expectedTitle);

      const updated = await db.getConversation(draft.id);
      expect(updated?.title).toBe(expectedTitle);
      expect(updated?.title.length).toBeLessThanOrEqual(53); // 50 + '...'
    });
  });

  describe('Message Management', () => {
    it('should add message to conversation', async () => {
      const conversation = await db.createConversation('Test');

      await db.addMessage(conversation.id, 'user', 'Hello, world!');

      const messages = await db.getMessages(conversation.id);
      expect(messages).toHaveLength(1);
      expect(messages[0].role).toBe('user');
      expect(messages[0].content).toBe('Hello, world!');
    });

    it('should retrieve messages in chronological order', async () => {
      const conversation = await db.createConversation('Test');

      await db.addMessage(conversation.id, 'user', 'First');
      await db.addMessage(conversation.id, 'assistant', 'Second');
      await db.addMessage(conversation.id, 'user', 'Third');

      const messages = await db.getMessages(conversation.id);

      expect(messages).toHaveLength(3);
      expect(messages[0].content).toBe('First');
      expect(messages[1].content).toBe('Second');
      expect(messages[2].content).toBe('Third');
    });

    it('should handle tool_calls in messages', async () => {
      const conversation = await db.createConversation('Test');
      const toolCalls = [{ id: 'call_1', type: 'function', function: { name: 'test', arguments: '{}' } }];

      await db.addMessage(conversation.id, 'assistant', 'Using tool', {
        toolCalls: toolCalls
      });

      const messages = await db.getMessages(conversation.id);
      expect(messages[0].tool_calls).toBe(JSON.stringify(toolCalls));
    });
  });

  describe('Database Initialization', () => {
    it('should create tables on initialization', async () => {
      // Database is already initialized in beforeEach
      // Just verify we can create conversations and messages
      const conversation = await db.createConversation('Test');
      await db.addMessage(conversation.id, 'user', 'Test message');

      const messages = await db.getMessages(conversation.id);
      expect(messages).toHaveLength(1);
    });
  });
});
