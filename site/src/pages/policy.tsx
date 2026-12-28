import { Mail, MapPin, Phone } from 'lucide-react';
import { useI18n, useT } from '@/lib/i18n';
import { useConfig, useTitle } from '~/lib/site';

type Text = { title: string; parts: [string, string][] };
type Name = 'terms' | 'refunds' | 'privacy';
const TEXT: Record<string, Record<Name, Text>> = {
  en: {
    terms: { title: 'Terms and conditions', parts: [
      ['What we do', 'We help you book people for work at home, such as cleaning, repairs and house help. We call the people nearest to you, and the first one free takes the job.'],
      ['Booking', 'A booking is a request until we confirm it. Please give the right address and phone number, and be at home, or have someone there, at the time you chose.'],
      ['Prices', 'Prices are in rupees. A starting price can change after we see the work. We tell you the new price first, and you decide whether to go ahead.'],
      ['Payment', 'Some services ask for a small advance through Cashfree when you book. It is part of your final bill, not extra. You pay the rest online once the work has started. You then get a code, and the job is finished only when you give it. We never see or keep your card or UPI PIN.'],
      ['Your account', 'Keep your password private. We may close accounts that are used for false bookings or to harm others.'],
      ['Problems', 'If something is not right, open the booking and choose "Report a problem", or contact us.'] ] },
    refunds: { title: 'Refunds and cancellations', parts: [
      ['Cancelling', 'You can cancel in My bookings before the work starts. The page of each service says how late you can cancel for free, and whether a late fee applies.'],
      ['If we cancel', 'If we cannot take your booking, or nobody can come, you get back everything you paid, including the advance.'],
      ['If you cancel', 'You get back what you paid, less the late cancellation fee if one applies. The fee is shown before you confirm.'],
      ['If the work was not good', 'Tell us with "Report a problem" in the booking. We look at it and correct the work or refund a fair part of the price.'],
      ['How refunds are paid', 'Refunds go back to the card, bank account or UPI you paid with. Banks usually take 5 to 7 working days after we send the refund.'] ] },
    privacy: { title: 'Privacy', parts: [
      ['What we keep', 'Your name, email, phone number, address, and the bookings, messages and reviews you make.'],
      ['Why', 'To arrange your visits, answer you and keep a record of payments. We do not sell your details.'],
      ['Who sees it', 'The person who does your job sees your name, address and phone number only while the job is open. Cashfree receives your name, phone number and the amount when you pay online.'],
      ['Where you are', 'Only if you tap "Detect my location", your position is sent to us once to find your place. We do not keep it. If you then ask us to come to a new area, we keep the place, its position and the phone number you give, so that we can tell you when we start there.'],
      ['Your choice', 'You can change your details in your account. You can also delete your account there. We may have to keep payment records as the law requires.'] ] },
  },
  te: {
    terms: { title: 'నిబంధనలు, షరతులు', parts: [
      ['మేము ఏం చేస్తాము', 'శుభ్రపరచడం, మరమ్మతులు, ఇంటి పనుల వంటి వాటికి మనుషులను బుక్ చేసుకోవడంలో సహాయం చేస్తాము. మీకు దగ్గరలో ఉన్నవారికి కాల్ చేస్తాము, ఖాళీగా ఉన్న మొదటి వ్యక్తి పని తీసుకుంటారు.'],
      ['బుకింగ్', 'మేము నిర్ధారించే వరకు బుకింగ్ ఒక అభ్యర్థన మాత్రమే. సరైన చిరునామా, ఫోన్ నంబర్ ఇవ్వండి. మీరు ఎంచుకున్న సమయానికి మీరు లేదా మీ వారు ఇంట్లో ఉండాలి.'],
      ['ధరలు', 'ధరలు రూపాయల్లో ఉంటాయి. పని చూసిన తర్వాత ప్రారంభ ధర మారవచ్చు. కొత్త ధర ముందే చెబుతాము, కొనసాగాలో లేదో మీరే నిర్ణయించుకోవచ్చు.'],
      ['చెల్లింపు', 'కొన్ని సేవలకు బుక్ చేసేటప్పుడు Cashfree ద్వారా చిన్న అడ్వాన్స్ చెల్లించాలి. అది మీ చివరి బిల్లులో భాగమే, అదనం కాదు. మిగిలినది పని మొదలైన తర్వాత ఆన్‌లైన్‌లో చెల్లిస్తారు. అప్పుడు మీకు ఒక కోడ్ వస్తుంది, మీరు దాన్ని చెప్పినప్పుడే పని పూర్తవుతుంది. మీ కార్డు వివరాలు, UPI PIN మాకు కనిపించవు, మేము దాచుకోము.'],
      ['మీ ఖాతా', 'మీ పాస్‌వర్డ్ ఎవరికీ చెప్పకండి. తప్పుడు బుకింగ్‌లకు లేదా ఇతరులకు హాని చేయడానికి వాడే ఖాతాలను మూసివేయవచ్చు.'],
      ['సమస్యలు', 'ఏదైనా సరిగా లేకపోతే, బుకింగ్ తెరిచి "సమస్య తెలియజేయండి" ఎంచుకోండి, లేదా మమ్మల్ని సంప్రదించండి.'] ] },
    refunds: { title: 'రీఫండ్‌లు, రద్దు', parts: [
      ['రద్దు చేయడం', 'పని మొదలయ్యే ముందు నా బుకింగ్‌లలో రద్దు చేయవచ్చు. ఎప్పటివరకు ఉచితంగా రద్దు చేయవచ్చో, ఆలస్య రుసుము ఉందో లేదో ప్రతి సేవ పేజీలో ఉంటుంది.'],
      ['మేము రద్దు చేస్తే', 'మీ బుకింగ్ తీసుకోలేకపోతే, లేదా ఎవరూ రాలేకపోతే, అడ్వాన్స్‌తో సహా మీరు చెల్లించినదంతా తిరిగి ఇస్తాము.'],
      ['మీరు రద్దు చేస్తే', 'ఆలస్య రద్దు రుసుము ఉంటే అది తీసివేసి, మిగిలినది తిరిగి ఇస్తాము. మీరు నిర్ధారించే ముందే ఆ రుసుము చూపిస్తాము.'],
      ['పని బాగా లేకపోతే', 'బుకింగ్‌లో "సమస్య తెలియజేయండి" ద్వారా చెప్పండి. మేము చూసి పనిని సరిచేస్తాము లేదా ధరలో న్యాయమైన భాగం తిరిగి ఇస్తాము.'],
      ['రీఫండ్ ఎలా వస్తుంది', 'మీరు చెల్లించిన కార్డు, బ్యాంకు ఖాతా లేదా UPI కే డబ్బు తిరిగి వస్తుంది. మేము పంపిన తర్వాత బ్యాంకులకు సాధారణంగా 5 నుండి 7 పని దినాలు పడుతుంది.'] ] },
    privacy: { title: 'గోప్యత', parts: [
      ['మేము ఉంచుకునేవి', 'మీ పేరు, ఈమెయిల్, ఫోన్ నంబర్, చిరునామా, మీ బుకింగ్‌లు, సందేశాలు, సమీక్షలు.'],
      ['ఎందుకు', 'మీ పనులు ఏర్పాటు చేయడానికి, మీకు జవాబు ఇవ్వడానికి, చెల్లింపుల రికార్డు ఉంచడానికి. మీ వివరాలను మేము అమ్మము.'],
      ['ఎవరు చూస్తారు', 'మీ పని చేసే వ్యక్తికి ఆ పని పూర్తయ్యే వరకే మీ పేరు, చిరునామా, ఫోన్ నంబర్ కనిపిస్తాయి. ఆన్‌లైన్‌లో చెల్లిస్తే మీ పేరు, ఫోన్ నంబర్, మొత్తం Cashfree కు వెళ్తాయి.'],
      ['మీరు ఉన్న చోటు', '"నా ప్రదేశాన్ని గుర్తించు" నొక్కితేనే, మీ ప్రదేశాన్ని కనుగొనడానికి మీ స్థానం ఒక్కసారి మాకు వస్తుంది. దాన్ని మేము ఉంచుకోము. కొత్త ప్రాంతానికి రమ్మని మీరు అడిగితే, అక్కడ మొదలుపెట్టినప్పుడు చెప్పడానికి ఆ ఊరు, దాని స్థానం, మీరు ఇచ్చిన ఫోన్ నంబర్ ఉంచుకుంటాము.'],
      ['మీ ఎంపిక', 'మీ ఖాతాలో వివరాలు మార్చుకోవచ్చు. అక్కడే మీ ఖాతాను తొలగించుకోవచ్చు. చట్టం ప్రకారం చెల్లింపుల రికార్డులు ఉంచాల్సి రావచ్చు.'] ] },
  },
  hi: {
    terms: { title: 'नियम और शर्तें', parts: [
      ['हम क्या करते हैं', 'सफ़ाई, मरम्मत और घर के काम के लिए लोगों को बुक करने में हम आपकी मदद करते हैं। हम आपके सबसे पास के लोगों को बुलाते हैं, और जो पहले खाली हो वह काम लेता है।'],
      ['बुकिंग', 'जब तक हम पक्का न करें, बुकिंग केवल एक अनुरोध है। सही पता और फ़ोन नंबर दें। चुने हुए समय पर आप या आपका कोई व्यक्ति घर पर रहे।'],
      ['कीमतें', 'कीमतें रुपये में हैं। काम देखने के बाद शुरुआती कीमत बदल सकती है। नई कीमत हम पहले बताते हैं, आगे बढ़ना है या नहीं यह आप तय करते हैं।'],
      ['भुगतान', 'कुछ सेवाओं में बुक करते समय Cashfree से थोड़ा एडवांस देना होता है। यह आपके आख़िरी बिल का हिस्सा है, अलग से नहीं। बाकी पैसा काम शुरू होने के बाद ऑनलाइन देते हैं। तब आपको एक कोड मिलता है, और आपके कोड देने पर ही काम पूरा होता है। आपका कार्ड या UPI PIN हम न देखते हैं, न रखते हैं।'],
      ['आपका खाता', 'अपना पासवर्ड किसी को न बताएँ। झूठी बुकिंग या दूसरों को नुकसान पहुँचाने वाले खाते हम बंद कर सकते हैं।'],
      ['समस्या', 'कुछ ठीक न हो तो बुकिंग खोलकर "समस्या बताएं" चुनें, या हमसे संपर्क करें।'] ] },
    refunds: { title: 'रिफ़ंड और रद्द करना', parts: [
      ['रद्द करना', 'काम शुरू होने से पहले आप मेरी बुकिंग में जाकर रद्द कर सकते हैं। कब तक मुफ़्त रद्द कर सकते हैं और देर का शुल्क है या नहीं, यह हर सेवा के पेज पर लिखा है।'],
      ['अगर हम रद्द करें', 'अगर हम बुकिंग न ले पाएँ या कोई न आ सके, तो एडवांस सहित आपका दिया पूरा पैसा वापस मिलता है।'],
      ['अगर आप रद्द करें', 'देर से रद्द करने का शुल्क हो तो उसे घटाकर बाकी पैसा वापस मिलता है। पक्का करने से पहले शुल्क दिखाया जाता है।'],
      ['अगर काम ठीक न हो', 'बुकिंग में "समस्या बताएं" से हमें बताएँ। हम देखकर काम ठीक करते हैं या कीमत का उचित हिस्सा लौटाते हैं।'],
      ['रिफ़ंड कैसे मिलता है', 'पैसा उसी कार्ड, बैंक खाते या UPI में लौटता है जिससे आपने दिया था। हमारे भेजने के बाद बैंक को आम तौर पर 5 से 7 कामकाजी दिन लगते हैं।'] ] },
    privacy: { title: 'गोपनीयता', parts: [
      ['हम क्या रखते हैं', 'आपका नाम, ईमेल, फ़ोन नंबर, पता, और आपकी बुकिंग, संदेश और समीक्षाएँ।'],
      ['क्यों', 'आपका काम तय करने, आपको जवाब देने और भुगतान का रिकॉर्ड रखने के लिए। हम आपकी जानकारी नहीं बेचते।'],
      ['कौन देखता है', 'काम करने वाले व्यक्ति को आपका नाम, पता और फ़ोन नंबर केवल काम चलने तक दिखता है। ऑनलाइन भुगतान पर आपका नाम, फ़ोन नंबर और रकम Cashfree को जाती है।'],
      ['आप कहाँ हैं', 'केवल "मेरी जगह पता करें" दबाने पर, आपकी जगह ढूँढने के लिए आपका स्थान एक बार हमें मिलता है। हम उसे नहीं रखते। अगर आप हमें नए इलाके में आने को कहते हैं, तो वहाँ शुरू होने पर बताने के लिए हम वह जगह, उसका स्थान और आपका दिया फ़ोन नंबर रखते हैं।'],
      ['आपकी पसंद', 'आप अपने खाते में जानकारी बदल सकते हैं। वहीं आप अपना खाता हटा भी सकते हैं। कानून के अनुसार भुगतान के रिकॉर्ड रखने पड़ सकते हैं।'] ] },
  },
};

export function PolicyPage({ name }: { name: Name }) {
  const { lang } = useI18n(), p = (TEXT[lang] ?? TEXT.en!)[name];
  useTitle(p.title);
  return <article className="wrap max-w-3xl pt-8"><h1 className="text-[28px] font-semibold tracking-tight md:text-[34px]">{p.title}</h1>
    <div className="mt-8 space-y-7">{p.parts.map(([h, x]) => <section key={h}><h2 className="text-lg font-semibold">{h}</h2><p className="mt-1.5 max-w-[68ch] leading-relaxed text-ink/90">{x}</p></section>)}</div><Contact /></article>;
}
function Contact({ first }: { first?: boolean }) {
  const t = useT(), c = useConfig(), H = first ? 'h1' : 'h2';
  if (!c || (!first && !c.supportPhone && !c.supportEmail && !c.address)) return null;
  const row = 'flex items-start gap-3', icon = 'mt-1 size-4 shrink-0 text-brand';
  return <section className={first ? '' : 'mt-10 rounded-panel border p-6'}><H className={first ? 'text-[28px] font-semibold tracking-tight md:text-[34px]' : 'text-lg font-semibold'}>{t('Contact us')}</H><p className="mt-1 text-muted">{c.businessName}</p>
    <div className="mt-4 space-y-3">{c.supportPhone && <p className={row}><Phone className={icon} /><a className="hover:text-brand" href={`tel:${c.supportPhone}`}>{c.supportPhone}</a></p>}{c.supportEmail && <p className={row}><Mail className={icon} /><a className="break-all hover:text-brand" href={`mailto:${c.supportEmail}`}>{c.supportEmail}</a></p>}{c.address && <p className={row}><MapPin className={icon} /><span className="whitespace-pre-line">{c.address}</span></p>}</div>
    <p className="mt-5 text-sm text-muted">{t('About a booking? Open it in My bookings and send a message there. We answer faster.')}</p></section>;
}
export function ContactPage() { const t = useT(); useTitle(t('Contact us')); return <div className="wrap max-w-3xl pt-8"><Contact first /></div>; }
