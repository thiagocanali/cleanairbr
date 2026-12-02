import { getNeonRuntime } from '../_lib/neon-runtime.js';
import { handleGestaoResourceHttp } from '../_lib/http-bridge.js';
export default (req,res) => handleGestaoResourceHttp(req,res,getNeonRuntime);
