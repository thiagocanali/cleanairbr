import { getNeonRuntime } from '../../_lib/neon-runtime.js';
import { handleAuthHttp } from '../../_lib/http-bridge.js';
export default (req, res) => handleAuthHttp(req, res, getNeonRuntime);
