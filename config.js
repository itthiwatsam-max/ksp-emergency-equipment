/**
 * Schema & Category Configuration converted directly from App_Emergency Equipment.msapp
 * Maps all 9 inspection categories + EMMaster_List to Google Sheets tabs.
 */

export const APP_META = {
  appName: 'App_Emergency Equipment',
  homeTitle: 'เมนูหน้าหลัก',
  homeSubtitle: 'รายการตรวจอุปกรณ์ คลิกด้านล่าง',
  footerText: 'ความปลอดภัยทุกคนสร้างได้... safety section',
  organization: 'Kaset Phol Sugar Ltd.'
};

export const CHECK_CHOICES = ['ปกติ', 'ผิดปกติ', 'ไม่มี / N/A'];

export const PASS_FAIL_CHOICES = ['ผ่าน', 'ไม่ผ่าน', 'ไม่มี / N/A'];

export const CYCLE_CHOICES = ['รายสัปดาห์', 'รายเดือน', 'ครึ่งปี', 'รายปี'];

export const FACTORY_CHOICES = ['KSP / KPPP', 'KSP', 'KPPP'];

export const STATUS_CHOICES = ['ปกติ', 'ผิดปกติ', 'อยู่ระหว่างซ่อมแซม', 'แก้ไขเสร็จ'];

export const DAMAGED_CHOICES = [
  'ไม่มี',
  'กล่อง/ตัวเครื่องชำรุด',
  'หลอดไฟไม่ติด',
  'แบตเตอรี่เสื่อม',
  'ป้ายชำรุด/ไม่ชัดเจน',
  'มีสิ่งกีดขวาง',
  'ซีล/วาล์ว/สายชำรุด',
  'อุปกรณ์ไม่ครบ',
  'อื่นๆ (ระบุในหมายเหตุ)'
];

export const FIRE_TRUCK_LOCATIONS = [
  'โรงจอดรถดับเพลิง',
  'จุดสแตนด์บายหน้าโรงงาน',
  'อาคารคลังสินค้า',
  'พื้นที่ผลิต',
  'อื่นๆ'
];

export const DEFAULT_INSPECTORS = [
  'เจ้าหน้าที่ความปลอดภัย (จป.)',
  'ทีมดับเพลิงและกู้ภัย',
  'หัวหน้ากะความปลอดภัย'
];

export const MASTER_SHEET = {
  id: 'master',
  sheetName: 'EMMaster_List',
  title: 'ทะเบียนอุปกรณ์หลัก (EMMaster_List)',
  columns: ['ID', 'Title', 'EmType', 'Location', 'Status', 'QRCodeImage']
};

/**
 * Field types:
 * - 'text': single line text input
 * - 'textarea': multiline note input
 * - 'date': YYYY-MM-DD date picker (defaults to today)
 * - 'gps': lat, lng text input with live Geolocation button
 * - 'check': quick segmented pill buttons (ปกติ / ผิดปกติ / ไม่มี)
 * - 'status': status selector with color coding
 * - 'select': dropdown with option to type custom text (datalist)
 * - 'number': numeric count input
 * - 'photo': camera/file upload with compression + preview
 */
export const CATEGORIES = [
  {
    id: 'fire_exit',
    sheetName: 'EM02_Fire_Exit',
    shortName: 'Fire Exit',
    thaiName: 'ป้ายทางออกฉุกเฉิน',
    reportTitle: 'Fire Exit Inspection Report',
    screenTitle: 'EM02_Fire_Exit',
    image: './images/fire-exit.png',
    masterEmTypes: ['EM08_Fire_Exit', 'Fire Exit'],
    emTypeMatch: ['EM08_Fire_Exit', 'Fire Exit', 'FE-', 'EM02', 'EM08'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'รหัสอุปกรณ์ (Title)', type: 'text', required: true, placeholder: 'เช่น FE-WH-002' },
      { key: 'Location', label: 'สถานที่ติดตั้ง (Location)', type: 'text', required: true, placeholder: 'เช่น ภายในอาคารคลังสินค้า' },
      { key: 'GPS_location', label: 'พิกัด GPS (GPS_location)', type: 'gps', placeholder: 'ละติจูด, ลองจิจูด' },
      { key: 'InspectDate', label: 'วันที่ตรวจ (InspectDate)', type: 'date', required: true },
      { key: 'InspectorName', label: 'ผู้ตรวจ (InspectorName)', type: 'select', options: DEFAULT_INSPECTORS, required: true, allowCustom: true },
      { key: 'Box', label: 'กล่อง / ตัวป้าย (Box)', type: 'check' },
      { key: 'Light', label: 'หลอดไฟส่องสว่าง (Light)', type: 'check' },
      { key: 'Battery', label: 'แบตเตอรี่ (Battery)', type: 'check' },
      { key: 'Cleaning', label: 'ความสะอาด (Cleaning)', type: 'check' },
      { key: 'Re_Charging', label: 'ระบบชาร์จไฟ (Re_Charging)', type: 'check' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Damaged_item_list', label: 'รายการชำรุด (Damaged_item_list)', type: 'select', options: DAMAGED_CHOICES, allowCustom: true },
      { key: 'Remark', label: 'หมายเหตุ (Remark)', type: 'textarea', placeholder: 'รายละเอียดเพิ่มเติม...' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายอุปกรณ์ (PhotoEqiupment)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  },
  {
    id: 'emergency_light',
    sheetName: 'EM03_Emergency_Light_Logs',
    shortName: 'Emergency light',
    thaiName: 'ไฟฉุกเฉิน',
    reportTitle: 'Emergency Light Inspection Report',
    screenTitle: 'EM03_Emergency_Light_Logs',
    image: './images/emergency-light.png',
    masterEmTypes: ['EM03_Emergency_Light', 'Emergency Light', 'Emergency light'],
    emTypeMatch: ['EM03_Emergency_Light', 'Emergency Light', 'Emergency light', 'EL-', 'EM03'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'รหัสอุปกรณ์ (Title)', type: 'text', required: true, placeholder: 'เช่น EL-001' },
      { key: 'Location', label: 'สถานที่ติดตั้ง (Location)', type: 'text', required: true, placeholder: 'เช่น อาคารสำนักงานชั้น 1' },
      { key: 'GPS_location', label: 'พิกัด GPS (GPS_location)', type: 'gps', placeholder: 'ละติจูด, ลองจิจูด' },
      { key: 'InspectDate', label: 'วันที่ตรวจ (InspectDate)', type: 'date', required: true },
      { key: 'InspectorName', label: 'ผู้ตรวจ (InspectorName)', type: 'select', options: DEFAULT_INSPECTORS, required: true, allowCustom: true },
      { key: 'Box', label: 'ตัวเครื่อง / กล่อง (Box)', type: 'check' },
      { key: 'Light', label: 'หลอดไฟฉุกเฉิน (Light)', type: 'check' },
      { key: 'Battery', label: 'แบตเตอรี่ (Battery)', type: 'check' },
      { key: 'Cleaning', label: 'ความสะอาด (Cleaning)', type: 'check' },
      { key: 'Re-Charging', label: 'การชาร์จไฟ (Re-Charging)', type: 'check' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Damaged_item_list', label: 'รายการชำรุด (Damaged_item_list)', type: 'select', options: DAMAGED_CHOICES, allowCustom: true },
      { key: 'Remark', label: 'หมายเหตุ (Remark)', type: 'textarea', placeholder: 'รายละเอียดเพิ่มเติม...' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายอุปกรณ์ (PhotoEqiupment)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  },
  {
    id: 'manual_pull',
    sheetName: 'Manual Pull Station',
    shortName: 'Manual pull',
    thaiName: 'สัญญาณแจ้งเหตุเพลิงไหม้',
    reportTitle: 'Fire Alarm Inspection Report',
    screenTitle: 'Manual Pull Station',
    image: './images/manual-pull.png',
    masterEmTypes: ['EM01_Fire_Alarm', 'Manual Pull', 'Manual Pull Station'],
    emTypeMatch: ['EM01_Fire_Alarm', 'Fire_Alarm', 'Manual Pull', 'Manual Pull Station', 'MP-', 'EM01'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'รหัสอุปกรณ์ (Title)', type: 'text', required: true, placeholder: 'เช่น MP-001' },
      { key: 'Location', label: 'สถานที่ติดตั้ง (Location)', type: 'text', required: true, placeholder: 'เช่น ทางเดินอาคารผลิต' },
      { key: 'GPS_location', label: 'พิกัด GPS (GPS_location)', type: 'gps', placeholder: 'ละติจูด, ลองจิจูด' },
      { key: 'InspectDate', label: 'วันที่ตรวจ (InspectDate)', type: 'date', required: true },
      { key: 'InspectorName', label: 'ผู้ตรวจ (InspectorName)', type: 'select', options: DEFAULT_INSPECTORS, required: true, allowCustom: true },
      { key: 'ไม่มีสิ่งกีดขวาง', label: 'ไม่มีสิ่งกีดขวาง', type: 'check' },
      { key: 'สภาพอุปกรณ์', label: 'สภาพอุปกรณ์', type: 'check' },
      { key: 'ป้ายชี้บ่ง', label: 'ป้ายชี้บ่ง', type: 'check' },
      { key: 'ความสะอาด', label: 'ความสะอาด', type: 'check' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Damaged_item_list', label: 'รายการชำรุด (Damaged_item_list)', type: 'select', options: DAMAGED_CHOICES, allowCustom: true },
      { key: 'Remark', label: 'หมายเหตุ (Remark)', type: 'textarea', placeholder: 'รายละเอียดเพิ่มเติม...' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายอุปกรณ์ (PhotoEqiupment)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  },
  {
    id: 'fire_hose',
    sheetName: 'Fire Hose',
    shortName: 'Fire Hose',
    thaiName: 'ตู้สายฉีดน้ำดับเพลิง',
    reportTitle: 'Fire Hose and Stand pipe Inspection Report',
    screenTitle: 'Fire Hose',
    image: './images/fire-hose.png',
    masterEmTypes: ['EM05_Fire_Hose', 'EM07_Fire_Department_Connection', 'Fire Hose'],
    emTypeMatch: ['EM05_Fire_Hose', 'EM07_Fire_Department_Connection', 'Fire Hose', 'FHC-', 'FH-', 'EM05', 'EM07'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'รหัสอุปกรณ์ (Title)', type: 'text', required: true, placeholder: 'เช่น FH-001' },
      { key: 'Location', label: 'สถานที่ติดตั้ง (Location)', type: 'text', required: true, placeholder: 'เช่น หน้าคลังสินค้า 1' },
      { key: 'GPS_location', label: 'พิกัด GPS (GPS_location)', type: 'gps', placeholder: 'ละติจูด, ลองจิจูด' },
      { key: 'InspectDate', label: 'วันที่ตรวจ (InspectDate)', type: 'date', required: true },
      { key: 'InspectorName', label: 'ผู้ตรวจ (InspectorName)', type: 'select', options: DEFAULT_INSPECTORS, required: true, allowCustom: true },
      { key: 'ซีล', label: 'ซีล', type: 'check' },
      { key: 'วาวล์ควบคุม', label: 'วาวล์ควบคุม', type: 'check' },
      { key: 'สายฉีด', label: 'สายฉีด', type: 'check' },
      { key: 'หัวฉีด/ข้อต่อ', label: 'หัวฉีด/ข้อต่อ', type: 'check' },
      { key: 'ประตูปิดล็อค', label: 'ประตูปิดล็อค', type: 'check' },
      { key: 'ป้ายสัญลักษณ์', label: 'ป้ายสัญลักษณ์', type: 'check' },
      { key: 'ป้ายวิธีใช้', label: 'ป้ายวิธีใช้', type: 'check' },
      { key: 'รองเท้า', label: 'รองเท้า / อุปกรณ์เสริม', type: 'text', placeholder: 'เช่น ครบ / ปกติ' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Remark', label: 'หมายเหตุ (Remark)', type: 'textarea', placeholder: 'รายละเอียดเพิ่มเติม...' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายอุปกรณ์ (PhotoEqiupment)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  },
  {
    id: 'shower_eyewash',
    sheetName: 'Shower Eye wash',
    shortName: 'Shower & Eye wash',
    thaiName: 'ฝักบัวและอ่างล้างตาฉุกเฉิน',
    reportTitle: 'Emergency Shower & Eye Wash Inspection Report',
    screenTitle: 'Shower Eye wash',
    image: './images/shower-eyewash.png',
    masterEmTypes: ['EM04_Emergency_Shower', 'Shower Eye wash', 'Shower & Eye wash'],
    emTypeMatch: ['EM04_Emergency_Shower', 'Shower', 'Eyewash', 'EW-', 'EM04'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'รหัสอุปกรณ์ (Title)', type: 'text', required: true, placeholder: 'เช่น SE-001' },
      { key: 'Location', label: 'สถานที่ติดตั้ง (Location)', type: 'text', required: true, placeholder: 'เช่น ห้องปฏิบัติการเคมี' },
      { key: 'GPS_location', label: 'พิกัด GPS (GPS_location)', type: 'gps', placeholder: 'ละติจูด, ลองจิจูด' },
      { key: 'InspectDate', label: 'วันที่ตรวจ (InspectDate)', type: 'date', required: true },
      { key: 'InspectorName', label: 'ผู้ตรวจ (InspectorName)', type: 'select', options: DEFAULT_INSPECTORS, required: true, allowCustom: true },
      { key: 'ไม่มีสิ่งกีดขวาง', label: 'ไม่มีสิ่งกีดขวาง', type: 'check' },
      { key: 'สภาพอุปกรณ์', label: 'สภาพอุปกรณ์', type: 'check' },
      { key: 'ป้ายชี้บ่ง', label: 'ป้ายชี้บ่ง', type: 'check' },
      { key: 'ความสะอาด', label: 'ความสะอาด', type: 'check' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Damaged_item_list', label: 'รายการชำรุด (Damaged_item_list)', type: 'select', options: DAMAGED_CHOICES, allowCustom: true },
      { key: 'Remark', label: 'หมายเหตุ (Remark)', type: 'textarea', placeholder: 'รายละเอียดเพิ่มเติม...' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายอุปกรณ์ (PhotoEqiupment)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  },
  {
    id: 'chemical',
    sheetName: 'Chemical Absorbance',
    shortName: 'วัสดุดูดซับ',
    thaiName: 'ชุดดูดซับสารเคมี',
    reportTitle: 'Chemical Absorbance Inspection Report',
    screenTitle: 'Chemical Absorbance',
    image: './images/chemical.png',
    masterEmTypes: ['EM09_Chemical_Absorbance', 'EM06_Chemical Recovery_Equipment_Cabinet', 'Chemical Absorbance', 'วัสดุดูดซับ'],
    emTypeMatch: ['EM09_Chemical_Absorbance', 'EM06_Chemical', 'Chemical', 'CA-', 'CEC-', 'EM09', 'EM06'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'รหัสอุปกรณ์ (Title)', type: 'text', required: true, placeholder: 'เช่น CH-001' },
      { key: 'Location', label: 'สถานที่ติดตั้ง (Location)', type: 'text', required: true, placeholder: 'เช่น คลังสารเคมี' },
      { key: 'GPS_location', label: 'พิกัด GPS (GPS_location)', type: 'gps', placeholder: 'ละติจูด, ลองจิจูด' },
      { key: 'InspectDate', label: 'วันที่ตรวจ (InspectDate)', type: 'date', required: true },
      { key: 'InspectorName', label: 'ผู้ตรวจ (InspectorName)', type: 'select', options: DEFAULT_INSPECTORS, required: true, allowCustom: true },
      { key: 'ชุดเก็บกู้สารเคมี', label: 'ชุดเก็บกู้สารเคมี', type: 'check' },
      { key: 'แว่นครอบตานิรภัย', label: 'แว่นครอบตานิรภัย', type: 'check' },
      { key: 'ถุงมือยางป้องกันสารเคมี', label: 'ถุงมือยางป้องกันสารเคมี', type: 'check' },
      { key: 'รองเท้าบูทป้องกันสารเคมี', label: 'รองเท้าบูทป้องกันสารเคมี', type: 'check' },
      { key: 'ผ้าปิดจมูกป้องการสารเคมี', label: 'ผ้าปิดจมูกป้องกันสารเคมี', type: 'check' },
      { key: 'กระบังหน้า', label: 'กระบังหน้า', type: 'check' },
      { key: 'เทปขาวแดงกั้นเขตพื้นที่', label: 'เทปขาวแดงกั้นเขตพื้นที่', type: 'check' },
      { key: 'ป้ายสแตนสารเคมีหกรั่วไหล', label: 'ป้ายสแตนสารเคมีหกรั่วไหล', type: 'check' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Remark', label: 'หมายเหตุ (Remark)', type: 'textarea', placeholder: 'รายละเอียดเพิ่มเติม...' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายอุปกรณ์ (PhotoEqiupment)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  },
  {
    id: 'scba',
    sheetName: 'SCBA',
    shortName: 'SCBA',
    thaiName: 'เครื่องช่วยหายใจ (SCBA)',
    reportTitle: 'SCBA Inspection Report',
    screenTitle: 'SCBA',
    image: './images/scba.png',
    masterEmTypes: ['SCBA'],
    emTypeMatch: ['SCBA'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'รหัสอุปกรณ์ (Title)', type: 'text', required: true, placeholder: 'เช่น SCBA-001' },
      { key: 'Location', label: 'สถานที่ติดตั้ง (Location)', type: 'text', required: true, placeholder: 'เช่น ห้อง Safety' },
      { key: 'GPS_location', label: 'พิกัด GPS (GPS_location)', type: 'gps', placeholder: 'ละติจูด, ลองจิจูด' },
      { key: 'InspectDate', label: 'วันที่ตรวจ (InspectDate)', type: 'date', required: true },
      { key: 'InspectorName', label: 'ผู้ตรวจ (InspectorName)', type: 'select', options: DEFAULT_INSPECTORS, required: true, allowCustom: true },
      { key: 'หน้ากาก', label: 'หน้ากาก', type: 'check' },
      { key: 'สายรัดศีรษะ 5 จุด', label: 'สายรัดศีรษะ 5 จุด', type: 'check' },
      { key: 'อุปกรณ์ลดแรงดัน', label: 'อุปกรณ์ลดแรงดัน', type: 'check' },
      { key: 'ชุดควบคุมแรงดันสวมเข้ากับหน้ากาก', label: 'ชุดควบคุมแรงดันสวมเข้ากับหน้ากาก', type: 'check' },
      { key: 'ถังคาร์บอนคอมโพสิต', label: 'ถังคาร์บอนคอมโพสิต', type: 'check' },
      { key: 'แผ่นรองหลัง', label: 'แผ่นรองหลัง', type: 'check' },
      { key: 'สายรัดถังคาร์บอน', label: 'สายรัดถังคาร์บอน', type: 'check' },
      { key: 'ชุดสะพายหลัง', label: 'ชุดสะพายหลัง', type: 'check' },
      { key: 'เกจวัดแรงดัน', label: 'เกจวัดแรงดัน', type: 'check' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Remark', label: 'หมายเหตุ (Remark)', type: 'textarea', placeholder: 'เช่น แรงดันถัง 300 Bar...' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายอุปกรณ์ (PhotoEqiupment)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  },
  {
    id: 'fire_truck',
    sheetName: 'Fire Tuck',
    shortName: 'Fire Truck',
    thaiName: 'รถดับเพลิง (FM-022-59)',
    reportTitle: 'Fire Truck Inspection Report',
    screenTitle: 'Fire Truck',
    docCode: 'FM-022-59',
    docEffectiveDate: '23/04/68',
    docRevision: '00',
    image: './images/fire-truck.png',
    masterEmTypes: ['Fire Truck', 'Fire Tuck'],
    emTypeMatch: ['Fire Truck', 'Fire Tuck', 'FT-'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'รหัส / ทะเบียนรถ (Title)', type: 'text', required: true, placeholder: 'เช่น FT-001' },
      { key: 'Location', label: 'จุดจอด / สถานที่ (Location)', type: 'select', options: FIRE_TRUCK_LOCATIONS, required: true, allowCustom: true },
      { key: 'InspectDate', label: 'วันที่ตรวจ (InspectDate)', type: 'date', required: true },
      { key: 'InspectorName', label: 'ผู้ตรวจ (InspectorName)', type: 'select', options: DEFAULT_INSPECTORS, required: true, allowCustom: true },
      { type: 'section', label: '📋 หัวข้อตรวจเช็ครถดับเพลิงและอุปกรณ์ดับเพลิง (FM-022-59)' },
      { key: 'รถน้ำดับเพลิง', label: '1. รถน้ำดับเพลิง (240 แรงม้า เครื่องสูบน้ำส่ง 2,000 ลิตร/นาที)', type: 'check' },
      { key: 'ระบบสัญญาณไฟโคมไฟส่องสว่าง', label: '1.2 ระบบสัญญาณไฟโคมไฟส่องสว่าง', type: 'check' },
      { key: 'ชุดถังน้ำดับเพลิง', label: '2. ชุดถังน้ำดับเพลิง (ขนาด 12,000 ลิตร)', type: 'check' },
      { key: 'เครื่องสูบน้ำดับเพลิงและระบบท่อน้ำ', label: '3. เครื่องสูบน้ำดับเพลิง และระบบท่อน้ำ', type: 'check' },
      { key: 'สายฉีดน้ำและตู้เก็บอุปกรณ์', label: '4. สายฉีดน้ำดับเพลิง ตู้เก็บอุปกรณ์', type: 'check' },
      { key: 'อุปกรณ์อื่นๆ', label: '4.2 อุปกรณ์อื่น ๆ', type: 'check' },
      { key: 'การทดสอบการฉีด', label: '5. การทดสอบการฉีด', type: 'check' },
      { type: 'section', label: '📋 รายการตรวจทั่วไป (เพิ่มเติม)' },
      { key: 'ป้ายชี้บ่ง', label: 'ป้ายชี้บ่ง', type: 'check' },
      { key: 'ความสะอาด', label: 'ความสะอาด', type: 'check' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Remark', label: 'หมายเหตุ (Remark)', type: 'textarea', placeholder: 'ระดับน้ำ, น้ำมัน, สัญญาณไฟ...' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายที่ 1 (PhotoEqiupment)', type: 'photo' },
      { key: 'Photo02', label: 'รูปถ่ายที่ 2 (Photo02)', type: 'photo' },
      { key: 'Photo03', label: 'รูปถ่ายที่ 3 (Photo03)', type: 'photo' },
      { key: 'Photo04', label: 'รูปถ่ายที่ 4 (Photo04)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  },
  {
    id: 'firefighting_suit',
    sheetName: 'รายการตรวจชุดดับเพลิง',
    shortName: 'ชุดดับเพลิง',
    thaiName: 'รายการตรวจชุดดับเพลิง',
    reportTitle: 'Firefighting Suit Inspection Report',
    screenTitle: 'FireFighting Suit',
    image: './images/firefighting-suit.svg',
    masterEmTypes: ['FireFighting Suit', 'Firefighting Suit', 'ชุดดับเพลิง'],
    emTypeMatch: ['FireFighting Suit', 'Firefighting Suit', 'ชุดดับเพลิง', 'FS-'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'รหัสชุด / ตู้ (Title)', type: 'text', required: true, placeholder: 'เช่น FS-001' },
      { key: 'Location', label: 'สถานที่จัดเก็บ (Location)', type: 'text', required: true, placeholder: 'เช่น ห้อง Safety / โรงจอดรถดับเพลิง' },
      { key: 'GPS_location', label: 'พิกัด GPS (GPS_location)', type: 'gps', placeholder: 'ละติจูด, ลองจิจูด' },
      { key: 'InspectDate', label: 'วันที่ตรวจ (InspectDate)', type: 'date', required: true },
      { key: 'InspectorName', label: 'ผู้ตรวจ (InspectorName)', type: 'select', options: DEFAULT_INSPECTORS, required: true, allowCustom: true },
      { key: 'ชุดดับเพลิง', label: 'ชุดดับเพลิง (จำนวน/ชุด)', type: 'number', placeholder: 'เช่น 1' },
      { key: 'หมวกดับเพลิง', label: 'หมวกดับเพลิง (จำนวน/ใบ)', type: 'number', placeholder: 'เช่น 1' },
      { key: 'หมวกผ้าคลุม', label: 'หมวกผ้าคลุม (จำนวน/ใบ)', type: 'number', placeholder: 'เช่น 1' },
      { key: 'ถุงมือหนัง', label: 'ถุงมือหนัง (จำนวน/คู่)', type: 'number', placeholder: 'เช่น 1' },
      { key: 'รองเท้าบูทดับเพลิง', label: 'รองเท้าบูทดับเพลิง (จำนวน/คู่)', type: 'number', placeholder: 'เช่น 1' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Remark', label: 'หมายเหตุ (Remark)', type: 'textarea', placeholder: 'สภาพชุดและอุปกรณ์...' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายอุปกรณ์ (PhotoEqiupment)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  },
  {
    id: 'fire_monitor',
    sheetName: 'Fire Monitor',
    shortName: 'Fire Monitor',
    thaiName: 'ปืนฉีดน้ำดับเพลิงประจำที่',
    reportTitle: 'Fire Monitor Inspection Report',
    screenTitle: 'Fire Monitor',
    image: './images/fire-monitor.png',
    masterEmTypes: ['Fire Monitor'],
    emTypeMatch: ['Fire Monitor', 'FM-'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'รหัสอุปกรณ์ (Title)', type: 'text', required: true, placeholder: 'เช่น FM-001' },
      { key: 'Location', label: 'สถานที่ติดตั้ง (Location)', type: 'text', required: true, placeholder: 'เช่น บริเวณถังเก็บน้ำมัน / อาคารผลิต' },
      { key: 'GPS_location', label: 'พิกัด GPS (GPS_location)', type: 'gps', placeholder: 'ละติจูด, ลองจิจูด' },
      { key: 'InspectDate', label: 'วันที่ตรวจ (InspectDate)', type: 'date', required: true },
      { key: 'InspectorName', label: 'ผู้ตรวจ (InspectorName)', type: 'select', options: DEFAULT_INSPECTORS, required: true, allowCustom: true },
      { key: 'ตัวล็อกตำแหน่ง ล็อกตำแหน่งได้แน่นหนา', label: '1. ตัวล็อกตำแหน่ง ล็อกตำแหน่งได้แน่นหนา', type: 'check' },
      { key: 'คันบังคับ แข็งแรง ควบคุมทิศทางง่าย', label: '2. คันบังคับ แข็งแรง ควบคุมทิศทางง่าย', type: 'check' },
      { key: 'โครงสร้างหลักไม่ชำรุด', label: '3. โครงสร้างหลักไม่ชำรุด', type: 'check' },
      { key: 'หน้าแปลน', label: '4. หน้าแปลน', type: 'check' },
      { key: 'จุดหมุน/ข้อต่อ', label: '5. จุดหมุน/ข้อต่อ', type: 'check' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Damaged_item_list', label: 'รายการชำรุด (Damaged_item_list)', type: 'select', options: DAMAGED_CHOICES, allowCustom: true },
      { key: 'Remark', label: 'หมายเหตุ (Remark)', type: 'textarea', placeholder: 'รายละเอียดเพิ่มเติม...' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายอุปกรณ์ (PhotoEqiupment)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  },
  {
    id: 'aed',
    sheetName: 'EM10_AED',
    shortName: 'AED',
    thaiName: 'เครื่องกระตุกหัวใจไฟฟ้า (AED)',
    reportTitle: 'AED Inspection Report',
    screenTitle: 'EM10_AED',
    image: './images/aed.svg',
    masterEmTypes: ['EM10_AED', 'AED'],
    emTypeMatch: ['EM10_AED', 'AED-', 'EM10'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'รหัสอุปกรณ์ (Title)', type: 'text', required: true, placeholder: 'เช่น AED-ADM-01' },
      { key: 'Location', label: 'สถานที่ติดตั้ง (Location)', type: 'text', required: true, placeholder: 'เช่น Admin_building_In_Front_HR_Office' },
      { key: 'GPS_location', label: 'พิกัด GPS (GPS_location)', type: 'gps', placeholder: 'ละติจูด, ลองจิจูด' },
      { key: 'InspectDate', label: 'วันที่ตรวจ (InspectDate)', type: 'date', required: true },
      { key: 'InspectorName', label: 'ผู้ตรวจ (InspectorName)', type: 'select', options: DEFAULT_INSPECTORS, required: true, allowCustom: true },
      { key: 'ตัวเครื่องและตู้เก็บ', label: '1. ตัวเครื่องและตู้เก็บ (ไม่มีสิ่งกีดขวาง)', type: 'check' },
      { key: 'ไฟแสดงสถานะพร้อมใช้งาน', label: '2. ไฟแสดงสถานะพร้อมใช้งาน (Ready Indicator)', type: 'check' },
      { key: 'แบตเตอรี่', label: '3. แบตเตอรี่ (สภาพและวันหมดอายุ)', type: 'check' },
      { key: 'แผ่นนำไฟฟ้า (Electrode Pads)', label: '4. แผ่นนำไฟฟ้า (ซองปิดสนิท/ไม่หมดอายุ)', type: 'check' },
      { key: 'ชุดอุปกรณ์ปฐมพยาบาลเสริม', label: '5. ชุดอุปกรณ์เสริม (กรรไกร/ถุงมือ/ผ้าเช็ด)', type: 'check' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Damaged_item_list', label: 'รายการชำรุด (Damaged_item_list)', type: 'select', options: DAMAGED_CHOICES, allowCustom: true },
      { key: 'Remark', label: 'หมายเหตุ (Remark)', type: 'textarea', placeholder: 'เช่น วันหมดอายุแบตเตอรี่ / แผ่นแปะ...' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายอุปกรณ์ (PhotoEqiupment)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  },
  {
    id: 'fire_pump',
    sheetName: 'Fire Pump',
    shortName: 'Fire Pump',
    thaiName: 'เครื่องสูบน้ำดับเพลิง (FM-022-15)',
    reportTitle: 'Fire Pump Inspection Report',
    screenTitle: 'Fire Pump Inspection Sheet',
    docCode: 'FM-022-15',
    docEffectiveDate: '27/03/68',
    docRevision: '02',
    image: './images/fire-pump.jpg',
    masterEmTypes: ['Fire Pump', 'EM11_Fire_Pump'],
    emTypeMatch: ['Fire Pump', 'FP-', 'EM11'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'หมายเลขเครื่อง (Title)', type: 'text', required: true, placeholder: 'เช่น FP-001' },
      { key: 'PlantName', label: 'ชื่อโรงงาน', type: 'select', options: FACTORY_CHOICES, required: true, allowCustom: true },
      { key: 'Location', label: 'ชื่อพื้นที่/อาคาร (Location)', type: 'text', required: true, placeholder: 'เช่น Fire Pump / ห้องเครื่องสูบน้ำดับเพลิง' },
      { key: 'InspectDate', label: 'วันที่ตรวจสอบ (InspectDate)', type: 'date', required: true },
      { key: 'GPS_location', label: 'พิกัด GPS (GPS_location)', type: 'gps', placeholder: 'ละติจูด, ลองจิจูด' },

      { type: 'section', label: '📋 การตรวจสอบ (ทุกสัปดาห์)' },
      { key: 'สภาพเครื่องสูบน้ำดับเพลิง', label: '1. สภาพเครื่องสูบน้ำดับเพลิง', type: 'passfail' },
      { key: 'สภาพระบบท่อและอุปกรณ์ยึดท่อ', label: '2. สภาพระบบท่อและอุปกรณ์ยึดท่อ', type: 'passfail' },
      { key: 'สภาพห้องและการระบายอากาศภายในห้อง', label: '3. สภาพห้องและการระบายอากาศภายในห้อง', type: 'passfail' },
      { key: 'ระดับความดันของแบตเตอรี่', label: '4. ระดับความดันของแบตเตอรี่', type: 'passfail' },
      { key: 'แบตเตอรี่1_Volt', label: '↳ แบตเตอรี่ 1 (Volt)', type: 'text', placeholder: 'เช่น 13.2' },
      { key: 'แบตเตอรี่1_Amp', label: '↳ แบตเตอรี่ 1 (Amp)', type: 'text', placeholder: 'เช่น 6' },
      { key: 'แบตเตอรี่2_Volt', label: '↳ แบตเตอรี่ 2 (Volt)', type: 'text', placeholder: 'เช่น 13.3' },
      { key: 'แบตเตอรี่2_Amp', label: '↳ แบตเตอรี่ 2 (Amp)', type: 'text', placeholder: 'เช่น 7' },
      { key: 'ระดับน้ำกลั่นในช่องแบตเตอรี่', label: '5. ระดับน้ำกลั่นในช่องแบตเตอรี่', type: 'passfail' },
      { key: 'ระดับน้ำหล่อเย็น', label: '6. ระดับน้ำหล่อเย็น', type: 'passfail' },
      { key: 'ระดับน้ำมันหล่อลื่น', label: '7. ระดับน้ำมันหล่อลื่น', type: 'passfail' },
      { key: 'ระดับน้ำมันเชื้อเพลิง', label: '8. ระดับน้ำมันเชื้อเพลิง (กรณีเครื่องยนต์ดีเซล)', type: 'passfail' },
      { key: 'ระดับน้ำมัน_ลิตร', label: '↳ ระดับน้ำมัน (ลิตร)', type: 'text', placeholder: 'เช่น 1100' },
      { key: 'สภาพการอุดตันของตัวกรอง_strainer', label: '9. สภาพการอุดตันของตัวกรอง (strainer) ระบบน้ำหล่อเย็น', type: 'passfail' },

      { type: 'section', label: '⚙️ การทดสอบ (ทุกสัปดาห์)' },
      { key: 'ทดสอบเครื่องยนต์ดีเซล_30นาที', label: '1. การทำงานของเครื่องสูบน้ำดับเพลิงแบบเครื่องยนต์ดีเซล (30 นาที)', type: 'passfail' },
      { key: 'จำนวนชั่วโมง_Diesel_pump', label: '2. จำนวนชั่วโมงการทำงานของ Diesel pump', type: 'passfail' },
      { key: 'Diesel_เริ่ม_ชม', label: '↳ Diesel pump เริ่ม (ชม.)', type: 'text', placeholder: 'เช่น 192.1' },
      { key: 'Diesel_หยุด_ชม', label: '↳ Diesel pump หยุด (ชม.)', type: 'text', placeholder: 'เช่น 192.6' },
      { key: 'การทำงาน_Jockey_pump', label: '3. การทำงานของ Jockey pump', type: 'passfail' },
      { key: 'Jockey_เริ่ม_psi', label: '↳ Jockey pump เริ่ม (psi)', type: 'text', placeholder: 'เช่น 100' },
      { key: 'Jockey_หยุด_psi', label: '↳ Jockey pump หยุด (psi)', type: 'text', placeholder: 'เช่น 125' },

      { type: 'section', label: '📅 การตรวจสอบตามรอบ (ทุกเดือน / 6 เดือน / 1 ปี)' },
      { key: 'ระดับน้ำในถังน้ำดับเพลิง_ทุกเดือน', label: 'ทุกเดือน: 1. ระดับน้ำในถังน้ำดับเพลิง/บ่อน้ำดับเพลิง', type: 'passfail' },
      { key: 'สภาพถังน้ำดับเพลิง_ทุก6เดือน', label: 'ทุก 6 เดือน: 1. สภาพถังน้ำดับเพลิง/บ่อน้ำดับเพลิง', type: 'passfail' },
      { key: 'เปลี่ยนถ่ายน้ำมันเครื่อง_ทุก1ปี', label: 'ทุก 1 ปี: 1. เปลี่ยนถ่ายน้ำมันเครื่องยนต์ (กรณีเครื่องยนต์ดีเซล)', type: 'passfail' },

      { type: 'section', label: '✍️ สรุปผลและการรับรอง' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Remark', label: 'ข้อเสนอแนะเพิ่มเติม (Remark)', type: 'textarea', placeholder: 'รายละเอียดหรือข้อเสนอแนะเพิ่มเติม...' },
      { key: 'InspectorName', label: 'ผู้ตรวจสอบ (InspectorName)', type: 'select', options: ['กานต์เทพ', ...DEFAULT_INSPECTORS], required: true, allowCustom: true },
      { key: 'ApproverName', label: 'ผู้รับรองการตรวจ', type: 'text', placeholder: 'ชื่อผู้รับรองการตรวจ' },
      { key: 'ApprovedDate', label: 'วันที่รับรอง', type: 'date' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายที่ 1 (PhotoEqiupment)', type: 'photo' },
      { key: 'Photo02', label: 'รูปถ่ายที่ 2 (Photo02)', type: 'photo' },
      { key: 'Photo03', label: 'รูปถ่ายที่ 3 (Photo03)', type: 'photo' },
      { key: 'Photo04', label: 'รูปถ่ายที่ 4 (Photo04)', type: 'photo' },
      { key: 'Photo05', label: 'รูปถ่ายที่ 5 (Photo05)', type: 'photo' },
      { key: 'Photo06', label: 'รูปถ่ายที่ 6 (Photo06)', type: 'photo' },
      { key: 'Photo07', label: 'รูปถ่ายที่ 7 (Photo07)', type: 'photo' },
      { key: 'Photo08', label: 'รูปถ่ายที่ 8 (Photo08)', type: 'photo' },
      { key: 'Photo09', label: 'รูปถ่ายที่ 9 (Photo09)', type: 'photo' },
      { key: 'Photo10', label: 'รูปถ่ายที่ 10 (Photo10)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  },
  {
    id: 'deluge_valve',
    sheetName: 'Deluge Valve',
    shortName: 'Deluge valve',
    thaiName: 'ระบบดับเพลิง Deluge Valve (ท่อเปิด)',
    reportTitle: 'บันทึกการทดสอบระบบดับเพลิง Deluge Valve สำหรับระบบท่อเปิด',
    screenTitle: 'Deluge Valve',
    image: './images/deluge-valve.jpg',
    masterEmTypes: ['Deluge Valve', 'Deluge valve', 'EM12_Deluge_Valve'],
    emTypeMatch: ['Deluge', 'DV-', 'EM12'],
    hasQR: true,
    fields: [
      { key: 'Title', label: 'รหัสอุปกรณ์ (Title)', type: 'text', required: true, placeholder: 'เช่น DV-001' },
      { key: 'Location', label: 'พื้นที่ (Location)', type: 'text', required: true, placeholder: 'เช่น Deluge valve No.1' },
      { key: 'InspectDate', label: 'วันที่ตรวจสอบ (InspectDate)', type: 'date', required: true },
      { key: 'InspectionCycle', label: 'รอบการตรวจเช็ค', type: 'cycle', required: true },
      { key: 'GPS_location', label: 'พิกัด GPS (GPS_location)', type: 'gps', placeholder: 'ละติจูด, ลองจิจูด' },

      { type: 'section', label: '❶ ส่วนที่ 1 : รายการตรวจสอบ (Inspection)' },
      { key: 'System_pressure_psi', label: '1.1 System pressure (psi)', type: 'text', placeholder: 'เช่น 90 หรือ 110' },
      { key: 'System_pressure_status', label: '1.1 ผลตรวจ System pressure', type: 'check' },
      { key: 'Supply_pressure_psi', label: '1.2 Supply pressure (psi)', type: 'text', placeholder: 'เช่น 0' },
      { key: 'Supply_pressure_status', label: '1.2 ผลตรวจ Supply pressure', type: 'check' },
      { key: 'วาล์วเมนควบคุม_Control_valve', label: '2. วาล์วเมนควบคุม Control valve (ปกติเปิด)', type: 'check' },
      { key: 'วาล์วสปริงเกอร์', label: '3. วาล์วสปริงเกอร์ (ปกติเปิด)', type: 'check' },
      { key: 'สิ่งกีดขวางอุปกรณ์', label: '4. สิ่งกีดขวางอุปกรณ์ระบบ Deluge Valve', type: 'check' },
      { key: 'ความสะอาดของอุปกรณ์', label: '5. ความสะอาดของอุปกรณ์ระบบ Deluge Valve', type: 'check' },
      { key: 'โครงสร้างของท่อ_วาล์ว', label: '6. โครงสร้างของท่อ วาล์ว (ท่อไม่ผุกร่อนเป็นสนิม)', type: 'check' },
      { key: 'หัวกระจายน้ำดับเพลิง_Sprinkler', label: '7. หัวกระจายน้ำดับเพลิง (Sprinkler) (ตรวจสภาพของหัว ไม่มีการรั่ว)', type: 'check' },
      { key: 'Sprinkler_Remark', label: '↳ หมายเหตุข้อ 7 (หัวกระจายน้ำดับเพลิง)', type: 'text', placeholder: 'เช่น -ไม่มีการรั่วของหัวสปริงเกอร์' },
      { key: 'วิธีการใช้', label: '8. วิธีการใช้ (ข้อความชัดเจน/ไม่หลุดร่อน)', type: 'check' },
      { key: 'ป้ายสถานะวาล์ว', label: '9. ป้ายสถานะวาล์ว (ไม่หลุดล่อน/ข้อความชัดเจน)', type: 'check' },

      { type: 'section', label: '❷ ส่วนที่ 2 : รายการทดสอบ (Test)' },
      { key: 'กดปุ่มแจ้งเหตุเพลิงไหม้_Manual_pull', label: '1. กดปุ่มแจ้งเหตุเพลิงไหม้ (Manual pull)', type: 'check' },
      { key: 'ทำการรีเซตระบบและวาล์ว', label: '2. ทำการรีเซตระบบ และวาล์ว', type: 'check' },
      { key: 'Main_Drain_Test', label: '3. ทำการทดสอบ Main Drain Test (D)', type: 'check' },
      { key: 'Alarm_Test', label: '4. ทำการทดสอบ Alarm Test (G)', type: 'check' },
      { key: 'Water_Level_Test', label: '5. ทำการทดสอบ Water Level (E)', type: 'check' },
      { key: 'Partial_Operational_Trip_Test', label: '6. ทำการทดสอบ Partial Operational Trip Test (B 1-2%+D)', type: 'check' },
      { key: 'Full_Operational_Trip_Test', label: '7. ทำการทดสอบ Full Operational Trip Test', type: 'check' },
      { key: 'Fault_Description', label: '8.1 ลักษณะปัญหาที่เจอ', type: 'textarea', placeholder: 'ระบุลักษณะปัญหาที่พบระหว่างการทดสอบ (ถ้ามี)...' },
      { key: 'Fault_Location', label: '8.2 ตำแหน่งของข้อผิดพลาด', type: 'textarea', placeholder: 'ระบุตำแหน่งที่เกิดข้อผิดพลาด (ถ้ามี)...' },
      { key: 'Fault_Resolution', label: '8.3 การแก้ไขปัญหา', type: 'textarea', placeholder: 'ระบุวิธีการแก้ไขปัญหา (ถ้ามี)...' },

      { type: 'section', label: '✍️ สรุปผลและการรับรอง (Inspection / Verify / Approval)' },
      { key: 'Status', label: 'สถานะรวม (Status)', type: 'status', required: true },
      { key: 'Remark', label: 'หมายเหตุเพิ่มเติม (Remark)', type: 'textarea', placeholder: 'รายละเอียดเพิ่มเติม...' },
      { key: 'InspectorName', label: 'Inspection — Checked by (ผู้ตรวจสอบ)', type: 'select', options: ['นาย อภิสิทธิ์ เลิศศิริ', ...DEFAULT_INSPECTORS], required: true, allowCustom: true },
      { key: 'VerifierName', label: 'Verify — Verified by (ผู้ทวนสอบ)', type: 'select', options: ['นาย อิทธิวัฒน์ สามแท่น'], allowCustom: true },
      { key: 'VerifiedDate', label: 'Verify Date (วันที่ทวนสอบ)', type: 'date' },
      { key: 'ApproverName', label: 'Approval — Approved by (ผู้อนุมัติ)', type: 'select', options: ['นาย มิตรภาพ มีคุณ'], allowCustom: true },
      { key: 'ApprovedDate', label: 'Approval Date (วันที่อนุมัติ)', type: 'date' },
      { key: 'PhotoEqiupment', label: 'รูปถ่ายอุปกรณ์ (PhotoEqiupment)', type: 'photo' },
      { key: 'PhotoAfterRepair', label: 'รูปถ่ายหลังแก้ไขเสร็จ (PhotoAfterRepair)', type: 'photo' }
    ]
  }
];

export function getCategoryById(id) {
  return CATEGORIES.find((c) => c.id === id) || null;
}

export function getCategoryBySheetName(sheetName) {
  return CATEGORIES.find((c) => c.sheetName === sheetName) || null;
}

export function matchesCategoryEmType(cat, emType) {
  if (!cat || !emType) return false;
  const norm = String(emType).trim().toLowerCase();
  if (Array.isArray(cat.masterEmTypes)) {
    return cat.masterEmTypes.some((t) => t.trim().toLowerCase() === norm);
  }
  return false;
}

export function getCategoryByEmType(emType, title = '') {
  const normType = String(emType || '').trim().toLowerCase();
  if (normType) {
    for (const cat of CATEGORIES) {
      if (matchesCategoryEmType(cat, normType)) {
        return cat;
      }
    }
  }
  const hay = `${emType || ''} ${title || ''}`.toLowerCase();
  for (const cat of CATEGORIES) {
    if (cat.emTypeMatch.some((m) => hay.includes(m.toLowerCase()))) {
      return cat;
    }
  }
  return null;
}
