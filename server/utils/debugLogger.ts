/**
 * Debug Logger Utility
 * 
 * Provides toggleable debug logging for admin operations.
 * Enable with DEBUG_ADMIN=1 environment variable.
 */

const DEBUG_ENABLED = process.env.DEBUG_ADMIN === '1';

interface DebugContext {
  endpoint?: string;
  userId?: string | number;
  sessionId?: string;
  operation?: string;
  [key: string]: any;
}

export class DebugLogger {
  private static formatMessage(level: string, message: string, context?: DebugContext): string {
    const timestamp = new Date().toISOString();
    const contextStr = context ? ` | Context: ${JSON.stringify(context)}` : '';
    return `[${timestamp}] 🐛 ${level}: ${message}${contextStr}`;
  }

  static debug(message: string, context?: DebugContext): void {
    if (!DEBUG_ENABLED) return;
    console.log(this.formatMessage('DEBUG', message, context));
  }

  static error(message: string, error?: any, context?: DebugContext): void {
    if (!DEBUG_ENABLED) return;
    console.error(this.formatMessage('ERROR', message, context));
    if (error) {
      console.error('🐛 Error Details:', error);
      if (error.stack) {
        console.error('🐛 Stack Trace:', error.stack);
      }
    }
  }

  static info(message: string, context?: DebugContext): void {
    if (!DEBUG_ENABLED) return;
    console.info(this.formatMessage('INFO', message, context));
  }

  static warn(message: string, context?: DebugContext): void {
    if (!DEBUG_ENABLED) return;
    console.warn(this.formatMessage('WARN', message, context));
  }

  static startOperation(operation: string, context?: DebugContext): void {
    if (!DEBUG_ENABLED) return;
    console.log(this.formatMessage('START', `Starting operation: ${operation}`, context));
  }

  static endOperation(operation: string, success: boolean, context?: DebugContext): void {
    if (!DEBUG_ENABLED) return;
    const status = success ? '✅ SUCCESS' : '❌ FAILED';
    console.log(this.formatMessage('END', `${status}: ${operation}`, context));
  }

  static logApiCall(method: string, path: string, statusCode: number, duration: number, context?: DebugContext): void {
    if (!DEBUG_ENABLED) return;
    const message = `${method} ${path} → ${statusCode} (${duration}ms)`;
    console.log(this.formatMessage('API', message, context));
  }
}

// Middleware to wrap admin endpoints with debug logging
export function debugMiddleware(operationName: string) {
  return (req: any, res: any, next: any) => {
    if (!DEBUG_ENABLED) return next();

    const startTime = Date.now();
    const context = {
      endpoint: `${req.method} ${req.path}`,
      sessionId: req.sessionID,
      operation: operationName,
      userAgent: req.headers['user-agent']?.substring(0, 50)
    };

    DebugLogger.startOperation(operationName, context);

    // Override res.json to log response
    const originalJson = res.json;
    res.json = function(data: any) {
      const duration = Date.now() - startTime;
      DebugLogger.logApiCall(req.method, req.path, res.statusCode, duration, {
        ...context,
        responseSize: JSON.stringify(data).length
      });
      return originalJson.call(this, data);
    };

    // Override res.status to catch errors
    const originalStatus = res.status;
    res.status = function(code: number) {
      if (code >= 400) {
        const duration = Date.now() - startTime;
        DebugLogger.error(`HTTP Error ${code}`, null, {
          ...context,
          statusCode: code,
          duration
        });
      }
      return originalStatus.call(this, code);
    };

    next();
  };
}

export default DebugLogger;