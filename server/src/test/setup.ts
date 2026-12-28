// Test setup - runs before all tests
// Set required environment variables (JWT_SECRET must be at least 32 chars)
process.env.JWT_SECRET = 'test-secret-key-for-testing-1234567890';
process.env.NODE_ENV = 'test';
