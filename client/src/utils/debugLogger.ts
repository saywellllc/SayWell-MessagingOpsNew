/**
 * Frontend Debug Logger Utility
 * 
 * Provides toggleable debug logging for admin frontend operations.
 * Enable with VITE_DEBUG_ADMIN=1 environment variable.
 */

const DEBUG_ENABLED = import.meta.env.VITE_DEBUG_ADMIN === '1';

interface DebugContext {
  component?: string;
  operation?: string;
  userId?: string | number;
  [key: string]: any;
}

export class FrontendDebugLogger {
  private static formatMessage(level: string, message: string, context?: DebugContext): string {
    const timestamp = new Date().toISOString();
    const contextStr = context ? ` | Context: ${JSON.stringify(context)}` : '';
    return `[${timestamp}] 🎯 ${level}: ${message}${contextStr}`;
  }

  static debug(message: string, context?: DebugContext): void {
    if (!DEBUG_ENABLED) return;
    console.log(this.formatMessage('DEBUG', message, context));
  }

  static error(message: string, error?: any, context?: DebugContext): void {
    if (!DEBUG_ENABLED) return;
    console.error(this.formatMessage('ERROR', message, context));
    if (error) {
      console.error('🎯 Error Details:', error);
      if (error.stack) {
        console.error('🎯 Stack Trace:', error.stack);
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
    console.group(this.formatMessage('START', `Starting: ${operation}`, context));
  }

  static endOperation(operation: string, success: boolean, context?: DebugContext): void {
    if (!DEBUG_ENABLED) return;
    const status = success ? '✅ SUCCESS' : '❌ FAILED';
    console.log(this.formatMessage('END', `${status}: ${operation}`, context));
    console.groupEnd();
  }

  static logApiCall(method: string, url: string, status?: number, duration?: number, context?: DebugContext): void {
    if (!DEBUG_ENABLED) return;
    const statusStr = status ? ` → ${status}` : '';
    const durationStr = duration ? ` (${duration}ms)` : '';
    const message = `${method} ${url}${statusStr}${durationStr}`;
    console.log(this.formatMessage('API', message, context));
  }

  static logComponentMount(componentName: string, props?: any): void {
    if (!DEBUG_ENABLED) return;
    const context = { component: componentName, props: props ? Object.keys(props) : [] };
    console.log(this.formatMessage('MOUNT', `Component mounted: ${componentName}`, context));
  }

  static logComponentUnmount(componentName: string): void {
    if (!DEBUG_ENABLED) return;
    console.log(this.formatMessage('UNMOUNT', `Component unmounted: ${componentName}`, { component: componentName }));
  }

  static logStateChange(componentName: string, stateName: string, oldValue: any, newValue: any): void {
    if (!DEBUG_ENABLED) return;
    const context = { 
      component: componentName, 
      stateName,
      oldValue: typeof oldValue === 'object' ? '[Object]' : oldValue,
      newValue: typeof newValue === 'object' ? '[Object]' : newValue
    };
    console.log(this.formatMessage('STATE', `State change: ${stateName}`, context));
  }

  static logPromiseRejection(error: any, context?: DebugContext): void {
    if (!DEBUG_ENABLED) return;
    console.error(this.formatMessage('REJECTION', 'Unhandled Promise Rejection', context));
    console.error('🎯 Promise rejection details:', error);
    if (error && error.stack) {
      console.error('🎯 Promise rejection stack:', error.stack);
    }
  }
}

// Global promise rejection handler
if (DEBUG_ENABLED) {
  window.addEventListener('unhandledrejection', (event) => {
    FrontendDebugLogger.logPromiseRejection(event.reason, {
      operation: 'global_handler',
      url: window.location.href
    });
  });
}

// Wrapper for admin API calls with debug logging
export function debugApiCall<T>(
  apiCall: () => Promise<T>,
  operation: string,
  context?: DebugContext
): Promise<T> {
  if (!DEBUG_ENABLED) return apiCall();

  FrontendDebugLogger.startOperation(operation, context);
  const startTime = Date.now();
  
  return apiCall()
    .then((result) => {
      const duration = Date.now() - startTime;
      FrontendDebugLogger.endOperation(operation, true, { ...context, duration });
      return result;
    })
    .catch((error) => {
      const duration = Date.now() - startTime;
      FrontendDebugLogger.error(`Failed: ${operation}`, error, { ...context, duration });
      FrontendDebugLogger.endOperation(operation, false, { ...context, duration });
      throw error;
    });
}

export default FrontendDebugLogger;