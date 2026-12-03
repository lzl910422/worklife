// 统一错误类型
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (msg, code = 'bad_request') => new ApiError(400, code, msg);
export const notFound = (msg = '记录不存在') => new ApiError(404, 'not_found', msg);
export const conflict = (msg, code = 'conflict') => new ApiError(409, code, msg);

export function assert(cond, status, code, message) {
  if (!cond) throw new ApiError(status, code, message);
}

/** 读取正整数参数 */
export function toId(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw badRequest('编号不合法');
  return n;
}

/** 必填字符串 */
export function requireText(value, field, { max = 500 } = {}) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw badRequest(`${field}不能为空`);
  }
  const text = value.trim();
  if (text.length > max) throw badRequest(`${field}不能超过 ${max} 个字`);
  return text;
}

/** 可选字符串 */
export function optionalText(value, { max = 2000 } = {}) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (text.length > max) throw badRequest(`内容不能超过 ${max} 个字`);
  return text === '' ? null : text;
}

export function toNumber(value, field, { min = -Infinity, max = Infinity } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) throw badRequest(`${field}必须是数字`);
  if (n < min || n > max) throw badRequest(`${field}超出取值范围`);
  return n;
}
