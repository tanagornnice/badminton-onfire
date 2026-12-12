// PromptPay QR payload (EMVCo) — pure, ไม่มี dependency (spec ข้อ 8)
// ลำดับ tag เรียงตาม npm promptpay-qr@0.5.0 (ใช้เป็นตัวเทียบใน tests): 00, 01, 29, 58, 53, 54, 63
// เบอร์โทร: 0812345678 → 0066812345678 (13 หลัก)
// CRC16-CCITT (poly 0x1021, เริ่ม 0xFFFF) คำนวณจาก payload + "6304"

const tlv = (id, value) => `${id}${String(value.length).padStart(2, '0')}${value}`;

/** CRC16-CCITT-FALSE (poly 0x1021, init 0xFFFF) ของ string ASCII → "ABCD" */
export function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** เบอร์มือถือไทย 10 หลัก (0xxxxxxxxx) → "0066xxxxxxxxx"; รูปแบบอื่น → null */
export function formatPhoneTarget(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (!/^0\d{9}$/.test(digits)) return null;
  return `0066${digits.slice(1)}`;
}

/**
 * สร้าง payload PromptPay จากเบอร์โทร
 * @param {string} phone  เบอร์ 10 หลัก เช่น 0812345678
 * @param {number} [amount] ยอดบาท (> 0 → QR แบบระบุยอด "dynamic"; ไม่ใส่ → "static" ให้ผู้จ่ายกรอกเอง)
 */
export function promptpayPayload(phone, amount) {
  const target = formatPhoneTarget(phone);
  if (!target) throw new Error('เบอร์ PromptPay ต้องเป็นเบอร์มือถือ 10 หลัก');
  const hasAmount = amount != null && Number(amount) > 0;
  if (amount != null && !(Number.isFinite(Number(amount)) && Number(amount) >= 0)) {
    throw new Error('ยอดเงินไม่ถูกต้อง');
  }
  const body = [
    tlv('00', '01'),
    tlv('01', hasAmount ? '12' : '11'),
    tlv('29', tlv('00', 'A000000677010111') + tlv('01', target)),
    tlv('58', 'TH'),
    tlv('53', '764'),
    hasAmount ? tlv('54', Number(amount).toFixed(2)) : '',
  ].join('');
  const toCrc = `${body}6304`;
  return toCrc + crc16(toCrc);
}
