// Namuna 9 (Form IX) intimation under Section 150(2), MLRC 1966. Fixed legal text, so it is a
// template, not AI output: the wording of a statutory notice should not vary between cases.
import { MUTATION_TYPES } from './rules.js';
import { NOTICE_DAYS } from './workflow.js';

function parties(a) {
  const t = a.txn || {};
  const holders = (a.record_712?.holders || []).map((h) => h.name);
  if (a.type === 'inheritance') return [...new Set([...(t.heirs || []).map((h) => h.name), ...holders.filter((h) => h !== t.deceased)])];
  if (a.type === 'loan_release') return [...holders, t.bank].filter(Boolean);
  return [...new Set([...(t.from || []), ...(t.to || []), ...holders])];
}

function proposed(a) {
  const t = a.txn || {};
  if (a.type === 'inheritance') return `मयत ${t.deceased} यांच्या नावे असलेल्या क्षेत्रावर वारस म्हणून ${(t.heirs || []).map((h) => `${h.name} (${h.relation})`).join(', ')} यांची नावे दाखल करणे`;
  if (a.type === 'loan_release') return `${t.bank} यांचा बोजा बेबाकी प्रमाणपत्र क्र. ${t.noc_no || '—'} नुसार कमी करणे`;
  return `${(t.from || []).join(', ')} यांच्याकडून ${(t.to || []).join(', ')} यांच्या नावे ${t.area} हे. क्षेत्र ${MUTATION_TYPES[a.type].mr} (दस्त क्र. ${t.doc_no || '—'}) अन्वये दाखल करणे`;
}

export function namuna9(a) {
  return {
    parties: parties(a),
    text: `नमुना नऊ
(महाराष्ट्र जमीन महसूल संहिता, 1966 चे कलम 150 (2) अन्वये सूचना)

प्रति, सर्व हितसंबंधित व्यक्ती:
${parties(a).map((p) => `  • ${p}`).join('\n')}

ज्याअर्थी, मौजे ${a.village}, तालुका शहापूर, जिल्हा ठाणे येथील गट क्र. ${a.survey_no} च्या संबंधात फेरफार नोंदवहीत फेरफार क्र. ${a.entry_no} अन्वये पुढीलप्रमाणे नोंद करण्यात आली आहे:
${proposed(a)}.

त्याअर्थी, या नोंदीबाबत आपली काही हरकत असल्यास ही सूचना मिळाल्यापासून ${NOTICE_DAYS} दिवसांच्या आत तलाठी, सजा ${a.village} किंवा मंडळ अधिकारी यांच्याकडे लेखी अथवा तोंडी हरकत नोंदवावी.

दिनांक: ${a.notice_date}
तलाठी, सजा ${a.village}`,
  };
}
