// Starter sales content (Spec 7, part 1a): the four prospect sequences and the partner email from
// sales-content/email-sequences-v1.md, and the call script library from call-scripts-v1.md.
// Generated from those files; edit the templates and scripts in the PSA, not here.

export type StarterEmail = { code: string; sequence: string; segment: string | null; tag: string | null; day: number; name: string; subject: string; body_html: string };

export const STARTER_EMAILS: StarterEmail[] = [
  {
    "code": "A1",
    "sequence": "A",
    "segment": "Professional services",
    "tag": "seq-prof-services",
    "day": 1,
    "name": "Prospect A1: client data at {company}",
    "subject": "client data at {{company}}",
    "body_html": "<p>{{greeting}},</p><p>{{opening_line}}</p><p>Firms like {{company}} hold a lot of client data, and insurers and clients now ask more questions about how it is protected.</p><p>I run Netevo, a local IT support company based in Hixon. We look after the computers, Microsoft 365 and security for small firms around Stafford, Stone and Lichfield, for a fixed monthly fee.</p><p>If it would help, I can do a free 30 minute IT and security check, either at your office or by video, and tell you plainly what is fine and what is not.</p><p>Would that be useful?</p>"
  },
  {
    "code": "A2",
    "sequence": "A",
    "segment": "Professional services",
    "tag": "seq-prof-services",
    "day": 7,
    "name": "Prospect A2: 5 quick questions",
    "subject": "5 quick questions",
    "body_html": "<p>{{greeting}},</p><p>A quick way to see how {{company}} would fare against the government's Cyber Essentials standard, which more clients and insurers now ask about:</p><ol><li>Does everyone have their own login, with no shared accounts?</li><li>Is multi-factor sign-in turned on for email?</li><li>Are all computers on a supported version of Windows?</li><li>Are updates installed within 14 days?</li><li>When someone leaves, is their access removed the same day?</li></ol><p>If any answer is \"not sure\", our free online readiness check takes 5 minutes and shows where the gaps are: <a href=\"{{ce_check_link}}\">{{ce_check_link}}</a></p>"
  },
  {
    "code": "A3",
    "sequence": "A",
    "segment": "Professional services",
    "tag": "seq-prof-services",
    "day": 21,
    "name": "Prospect A3: last note from me",
    "subject": "last note from me",
    "body_html": "<p>{{greeting}},</p><p>I won't keep emailing. One thing worth knowing: until the end of March 2027, or until the money runs out, the government's First Step Fund pays 75% of the cost of Cyber Essentials certification for small firms.</p><p>If {{company}} would like a free half-hour look at where you stand, just reply to this email and I'll find a time that suits you.</p>"
  },
  {
    "code": "B1",
    "sequence": "B",
    "segment": "Trades and construction",
    "tag": "seq-trades",
    "day": 1,
    "name": "Prospect B1: cyber essentials for tenders",
    "subject": "cyber essentials for tenders",
    "body_html": "<p>{{greeting}},</p><p>{{opening_line}}</p><p>More main contractors and councils now ask subcontractors for Cyber Essentials before they will add them to a framework or a tender list.</p><p>I run Netevo, an IT support company in Hixon. We look after the laptops, phones, email and file sharing for small firms across Staffordshire, so the office and the team on site can work without IT getting in the way.</p><p>I can do a free 30 minute check of where {{company}} stands. Would that help?</p>"
  },
  {
    "code": "B2",
    "sequence": "B",
    "segment": "Trades and construction",
    "tag": "seq-trades",
    "day": 7,
    "name": "Prospect B2: files on site",
    "subject": "files on site",
    "body_html": "<p>{{greeting}},</p><p>A common problem we see in firms like {{company}}: drawings, quotes and photos spread across personal phones, email attachments and a laptop in the office, with no backup.</p><p>Microsoft 365, which many firms already pay for, can keep all of that in one place that works on site and in the office, and is backed up.</p><p>Our free 5 minute online check shows what you have in place already: <a href=\"{{ce_check_link}}\">{{ce_check_link}}</a></p>"
  },
  {
    "code": "B3",
    "sequence": "B",
    "segment": "Trades and construction",
    "tag": "seq-trades",
    "day": 21,
    "name": "Prospect B3: last note from me",
    "subject": "last note from me",
    "body_html": "<p>{{greeting}},</p><p>I'll leave it here. If a contractor or council asks {{company}} for Cyber Essentials, the government's First Step Fund currently pays 75% of the certificate cost for small firms, until the end of March 2027 or until the money runs out.</p><p>Reply to this email any time if you would like a free half-hour look at your IT.</p>"
  },
  {
    "code": "C1",
    "sequence": "C",
    "segment": "Manufacturing",
    "tag": "seq-manufacturing",
    "day": 1,
    "name": "Prospect C1: customer security questionnaires",
    "subject": "customer security questionnaires",
    "body_html": "<p>{{greeting}},</p><p>{{opening_line}}</p><p>Many manufacturers around Stafford and Stoke are now being sent security questionnaires by their larger customers, and Cyber Essentials is often the first thing they ask for.</p><p>I run Netevo, a local IT support company in Hixon. We look after office and shop-floor IT for small firms for a fixed monthly fee, with no long call-centre queues.</p><p>I can do a free 30 minute check of where {{company}} stands. Would that be useful?</p>"
  },
  {
    "code": "C2",
    "sequence": "C",
    "segment": "Manufacturing",
    "tag": "seq-manufacturing",
    "day": 7,
    "name": "Prospect C2: the old server",
    "subject": "the old server",
    "body_html": "<p>{{greeting}},</p><p>In small manufacturers we often find one ageing server or PC that runs something important, such as stock, accounts or a machine, that nobody wants to touch.</p><p>It is usually the biggest risk in the building, and often the easiest to fix once someone looks at it properly.</p><p>Our free 5 minute online check shows where {{company}} stands on the basics: <a href=\"{{ce_check_link}}\">{{ce_check_link}}</a></p>"
  },
  {
    "code": "C3",
    "sequence": "C",
    "segment": "Manufacturing",
    "tag": "seq-manufacturing",
    "day": 21,
    "name": "Prospect C3: last note from me",
    "subject": "last note from me",
    "body_html": "<p>{{greeting}},</p><p>I won't keep emailing. If a customer asks {{company}} for Cyber Essentials, the government's First Step Fund currently pays 75% of the certificate cost for small firms, until the end of March 2027 or until the money runs out.</p><p>Just reply if you would like a free half-hour look at your IT. {{nearby_line}}</p>"
  },
  {
    "code": "D1",
    "sequence": "D",
    "segment": "General small office",
    "tag": "seq-general",
    "day": 1,
    "name": "Prospect D1: who looks after your IT?",
    "subject": "who looks after your IT?",
    "body_html": "<p>{{greeting}},</p><p>{{opening_line}}</p><p>In a lot of small firms around {{town}}, IT is looked after by whoever is most confident with computers, on top of their real job.</p><p>I run Netevo, a local IT support company in Hixon. For a fixed monthly fee per person, we look after your computers, Microsoft 365, backups and security, and you get one number to call when something goes wrong.</p><p>Would a free 30 minute check of where {{company}} stands be useful?</p>"
  },
  {
    "code": "D2",
    "sequence": "D",
    "segment": "General small office",
    "tag": "seq-general",
    "day": 7,
    "name": "Prospect D2: 5 quick questions",
    "subject": "5 quick questions",
    "body_html": "<p>{{greeting}},</p><p>A quick way to see how {{company}} would fare against the government's Cyber Essentials standard, which more customers and insurers now ask about:</p><ol><li>Does everyone have their own login, with no shared accounts?</li><li>Is multi-factor sign-in turned on for email?</li><li>Are all computers on a supported version of Windows?</li><li>Are updates installed within 14 days?</li><li>When someone leaves, is their access removed the same day?</li></ol><p>If any answer is \"not sure\", our free online readiness check takes 5 minutes and shows where the gaps are: <a href=\"{{ce_check_link}}\">{{ce_check_link}}</a></p>"
  },
  {
    "code": "D3",
    "sequence": "D",
    "segment": "General small office",
    "tag": "seq-general",
    "day": 21,
    "name": "Prospect D3: last note from me",
    "subject": "last note from me",
    "body_html": "<p>{{greeting}},</p><p>I'll leave it here. If you ever want a second opinion on the IT at {{company}}, just reply to this email and I'll arrange a free half-hour check at a time that suits you.</p>"
  },
  {
    "code": "P1",
    "sequence": "P",
    "segment": null,
    "tag": null,
    "day": 0,
    "name": "Partner mailing: phone lines and IT before 31 January",
    "subject": "phone lines and IT before 31 January",
    "body_html": "<p>{{greeting}},</p><p>Openreach switches off the old analogue phone lines on 31 January 2027. Anything still connected to them, such as phones, alarms and card machines, needs to move to a digital service before then.</p><p>[Partner name] can sort out your phones. If moving to new phones also means new broadband, Wi-Fi or computers, Netevo in Hixon can look after the IT side, with a free 30 minute check to start.</p><p>Reply to this email and we'll put you in touch.</p>"
  }
];

export const DEFAULT_CALL_SCRIPTS = "## 1. Warm call: opened twice or clicked\nUse for: the day-10 call in a sequence, or the PSA's engagement alert.\n\n**Open**\n\"Hi, is that {first_name}? It's Neil from Netevo in Hixon. I sent you a couple of emails about IT and Cyber Essentials. Have I caught you at an OK moment for two minutes?\"\n\n- If no: \"No problem, when's better?\" Book the call back and end.\n\n**Reason**\n\"I noticed you'd had a look at the one about [subject of the email they opened or the link they clicked], so I thought I'd ring rather than send another email.\"\n\n**Question** (pick one)\n- \"Who looks after your IT at the moment?\"\n- \"Has anyone, a customer, insurer or contractor, asked you about Cyber Essentials yet?\"\n- \"What's the most annoying thing about your IT right now?\"\n\nListen. Then:\n\n**Ask**\n\"What I'd suggest is a free half-hour check, at your office or on a video call. I'll go through your setup and tell you plainly what's fine and what isn't. No obligation. Would [day] or [day] work?\"\n\n---\n\n## 2. Health Check follow-up\nUse for: the Follow-up task created when someone submits the IT Health Check or Cyber Essentials Readiness Check (due within 2 days).\n\n**Open**\n\"Hi {first_name}, it's Neil from Netevo. Thanks for doing our readiness check on [day]. I've had a look at your answers and wanted to talk you through them. Is now OK?\"\n\n**Results**\n\"Overall you came out as [Likely to pass / Close / Not ready yet]. The main things I'd look at are [the 1 or 2 areas that scored 0]. The good news is [one area that scored well].\"\n\n**Question**\n\"Is Cyber Essentials something you've been asked for, or more for peace of mind?\"\n\"Who would normally sort these things out for you?\"\n\n**Ask**\n\"The quickest way forward is a 30 minute session where I look at the actual setup and give you a short written list of what to fix. It's free. Would [day] or [day] suit?\"\n\nIf they want a price straight away: \"It depends on the number of people and computers, but for most small firms it's around £70 per person per month. I'd rather check first so I don't quote you for things you don't need.\"\n\n---\n\n## 3. Cold call: Hot score with a recent trigger\nUse for: prospects scoring 70+ with a trigger in the last 90 days, who haven't engaged with email yet.\n\n**Open**\n\"Hi, is that {first_name}? It's Neil from Netevo, a local IT company in Hixon. I'll be quick. I saw that {company} [has moved to new premises / has a new director / has been growing], and that's often the point when IT starts to creak. Who looks after your IT at the moment?\"\n\n**If \"we have someone\"**\n\"That's good to hear. Are you happy with them, or is there anything you'd change?\" If happy: \"Great, I'll leave you be. Can I send you a note in case anything changes?\" Mark Not now.\n\n**If \"nobody\" or \"one of the staff\"**\n\"That's really common in firms your size. It usually works until something goes wrong. Would a free half-hour check be useful, just so you know where you stand?\"\n\n**Ask**\n\"Would [day] or [day] work?\"\n\n---\n\n## 4. Proposal follow-up\nUse for: the Review call 3 working days after a proposal is sent (Spec 5).\n\n**Open**\n\"Hi {first_name}, it's Neil from Netevo. I'm just checking you received the proposal I sent on [day], and whether you had any questions.\"\n\n**Questions**\n- \"Does it cover what you were expecting?\"\n- \"Is there anything in it you'd change?\"\n- \"Who else needs to look at it before you decide?\"\n- \"Is there a date you'd want to get started by?\"\n\n**If it's price**\n\"What were you expecting it to come to?\" Then look at removing optional lines or starting with fewer users, rather than cutting the per-user price.\n\n**If it's timing**\n\"When would be a better time?\" Set a call back for that date and mark the task.\n\n**Close**\n\"If it all looks right, I can send the agreement over today and we could start on [date].\"\n\n---\n\n## 5. Referral partner call (the Burton-on-Trent telephony company)\n\n**Open**\n\"Hi, it's Neil from Netevo, the IT support company in Hixon. I think we might be useful to each other. You do phones, and I do IT for small businesses, and with the analogue switch-off at the end of January a lot of your customers will be changing both.\"\n\n**Suggest**\n- \"When you come across a customer who needs IT help, could you pass them to me, and I'll do the same for phones?\"\n- \"Would you be open to a joint email to your customers in January about the switch-off, with a line about IT?\"\n- \"Do you normally pay or take a referral fee? I'm happy to agree something simple.\"\n\n**Close**\n\"Could we meet for half an hour before Christmas to agree how it'll work?\"\n\n---\n\n## Voicemail (all call types, under 20 seconds)\n\n\"Hi {first_name}, it's Neil from Netevo, the IT company in Hixon. I'm calling about [the email I sent / your readiness check]. No need to call back, I'll send you a short email, but if it's useful my number is [number]. Thanks.\"\n\nThen send a one-line email: \"Tried to call you earlier about [topic]. If a free 30 minute IT check would help, just reply with a day that suits.\"\n\n---\n\n## Common objections\n\n| They say | Reply |\n|---|---|\n| \"We already have an IT company.\" | \"Good. Are you happy with them? If ever not, we're local, in Hixon.\" Mark Not now, re-contact in 6 months. |\n| \"We're too small.\" | \"Most of our clients are under 20 people. It's a fixed monthly fee per person, so it scales with you.\" |\n| \"It's too expensive.\" | \"What does it cost you when the email or the server goes down for a day? The check is free, so you can decide after you've seen what's needed.\" |\n| \"My nephew / a member of staff does it.\" | \"That works for a lot of firms until they're on holiday or something big breaks. We can work alongside them.\" |\n| \"Send me some information.\" | \"Happy to. So I send the right thing, what's the main thing you'd want to know?\" Then send one short email and book a call back. |\n| \"Not now.\" | \"When would be a better time to talk?\" Set a call back for that month. |";
