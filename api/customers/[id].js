import { getNeonRuntime } from '../_lib/neon-runtime.js';
import { handleCustomersHttp } from '../_lib/http-bridge.js';
export default (req, res) => handleCustomersHttp(req, res, getNeonRuntime);
