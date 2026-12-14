// Lets scripts run under tsx import modules marked `import 'server-only'` (that package only
// exists inside Next.js). Use: tsx --import ./scripts/no-server-only.mjs scripts/….ts
import Module, { register } from 'node:module';

// tsx loads the project's .ts files as CommonJS…
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'server-only' ? {} : load.call(this, request, ...rest);
};

// …and ES modules through resolve hooks.
const hooks = `export async function resolve(specifier, context, next) {
  if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);
