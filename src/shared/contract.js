// Shared constants. Bundled in a private scope in each target.
const PRODUCT = '划词 AI';
const TASKS = Object.freeze({translate:'翻译', explain:'解释', polish:'润色', summary:'总结'});
const MODEL = 'deepseek-flash';
const API = 'https://api.deepseek.com';
const LIMIT = Object.freeze({text:12000, item:1700, batch:2500, count:44, longPage:32000, batches:20});
const PORT = 'huaci.v3.request';
const FAULTS = Object.freeze({
  ENDPOINT:'请填写有效的 HTTPS 接口根地址和模型名。本机地址也可使用 HTTP。',
  LOCAL:'此环境缺少可用的本地翻译。请到设置检查语言包，或选择免密钥的 MyMemory。',
  PACK:'请在设置页点击「准备语言包」，完成下载后重试。',
  CHANGED:'翻译设置已更新，请刷新网页再试。',
  AIONLY:'此引擎仅支持翻译。请到设置切换到 AI 服务后再试。',
  CAPTURE:'无法截取当前页面，请在普通网页按 Alt + Shift + S 重试。',
  KEY:'先在设置中添加自己的服务 API 密钥。',
  FORMAT:'密钥格式不正确，请重新复制完整的服务 API 密钥。',
  AUTH:'密钥无效或已失效，请在设置中更换。',
  BALANCE:'服务 API 余额不足，请检查账户余额。',
  PERMISSION:'请求被拒绝，请检查密钥的访问权限。',
  BUSY:'请求过于频繁，请稍候再试。已完成的翻译会保留。',
  TIMEOUT:'请求超时。请检查网络，稍后重试。',
  NETWORK:'连接失败，请检查网络和服务访问权限。',
  OFFLINE:'服务暂时不可用，请稍后再试。',
  ABORT:'已停止，已发出的请求仍可能计费。',
  PARTIAL:'回复不完整，未完成部分保留原文。可以重新尝试。',
  MODEL:'没有找到指定模型，请检查模型名和访问权限。',
  SENSITIVE:'这段文字疑似包含密钥，请先移除敏感信息。',
  LENGTH:'请将文字分为每段不超过 12,000 个字符的片段。',
  INVALID:'未能处理这些文字，请缩短或更换内容后重试。',
  STORAGE:'无法访问本机设置，请检查浏览器权限并重新保存密钥。',
  UNSUPPORTED:'脚本管理器未提供必要接口，请检查脚本授权并刷新网页。',
  UPDATED:'连接已中断，请刷新网页后重试。',
  RESTRICTED:'请打开普通网页。浏览器设置页、商店和内置 PDF 阅读器不支持此功能。'
});
function fault(code) {
  return Object.assign(new Error(FAULTS[code] || FAULTS.NETWORK),{code:FAULTS[code]?code:'NETWORK'});
}
function safeCode(error) {
  return (error && Object.hasOwn(FAULTS,error.code)) ? error.code : 'NETWORK';
}
function noteOf(error) { return FAULTS[safeCode(error)]; }
function hasSecret(text) {
  return /(?:\b(?:sk-|AIza)[\w-]{12,}|-----BEGIN [^-]*PRIVATE KEY-----|\bBearer\s+[a-z\d._+~-]{12,}|\b(?:api[_-]?key|access[_-]?token|password)\s*[:=]\s*["']?[^\s"']{8,})/i.test(text);
}
function checkKey(value) {
  const key = typeof value === 'string' ? value.trim() : '';
  if (!key) throw fault('KEY');
  if (!/^sk-[a-zA-Z0-9_-]{12,240}$/.test(key)) throw fault('FORMAT');
  return key;
}
function checkJob(job) {
  if (!job || typeof job.kind !== 'string') throw fault('INVALID');
  if (job.kind === 'text' && Object.hasOwn(TASKS,job.action) && typeof job.text === 'string' && job.text.trim()) {
    if (job.text.length > LIMIT.text) throw fault('LENGTH');
    if (hasSecret(job.text)) throw fault('SENSITIVE');
    return;
  }
  if (job.kind !== 'page' || !Array.isArray(job.texts) || !job.texts.length || job.texts.length > LIMIT.count) throw fault('INVALID');
  let size=0;
  for (const s of job.texts) {
    if (typeof s!=='string'||!s.trim()||s.length>LIMIT.item) throw fault('INVALID');
    if (hasSecret(s)) throw fault('SENSITIVE');
    size+=s.length;
  }
  if(size>LIMIT.batch) throw fault('INVALID');
}
