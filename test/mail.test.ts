import { test } from "node:test";
import { convertStamp } from "../src/core/zones.ts";
import assert from "node:assert/strict";
import { matchApplications, readMail, type MailCandidate } from "../src/core/mail.ts";
import { followUpsIcs } from "../src/core/export.ts";
import { stageAfterScheduling } from "../src/core/interviews.ts";

// Local noon on Wednesday 4 March 2026.
const NOW = new Date(2026, 2, 4, 12, 0);

test("a rejection is read even when it opens by thanking you for applying", () => {
  const r = readMail("Thank you for applying to Globex.\n\nAfter review, we have decided to move forward with other candidates.", NOW);
  assert.equal(r.kind, "rejection");
  assert.match(r.quote, /other candidates/);
});

test("rejections that never say \"other candidates\" are rejections", () => {
  for (const text of [
    "Thanks for applying. We have decided to move forward with candidates whose experience more closely matches our needs.",
    "We went with an internal candidate for this role.",
    "We won’t be progressing your application to the next stage.",
    "Unfortunately you have not been shortlisted.",
    "Unfortunately your application was unsuccessful on this occasion.",
  ])
    assert.equal(readMail(text, NOW).kind, "rejection", text);
  for (const text of [
    "Thanks for applying. Candidates who have not been selected will be told in May.",
    "Thanks for applying. If you have not been selected we will write to you.",
    "Thanks for applying. If unsuccessful, you may apply again in six months.",
  ])
    assert.equal(readMail(text, NOW).kind, "received", text);
  assert.equal(readMail("We are moving forward with candidates in stages, and would like to invite you to a phone screen.", NOW).kind, "interview");
});

test("an interview moved or called off is told apart from an invitation that says how to change it", () => {
  const read = (text: string) => {
    const r = readMail(text, NOW);
    return [r.kind, r.change, r.round?.date, r.round?.time];
  };
  assert.deepEqual(read("Your interview with Initech has been moved from Tuesday, March 10 at 2:00 PM to Thursday, March 12 at 3:00 PM ET."), ["interview", "moved", "2026-03-12", "15:00"]);
  assert.deepEqual(read("We've rescheduled your onsite for March 16 at 9 AM PT, instead of March 11 at 9 AM PT."), ["interview", "moved", "2026-03-16", "09:00"]);
  assert.deepEqual(read("Something came up. Could we push our chat to March 13 at 11 AM ET?"), ["interview", "moved", "2026-03-13", "11:00"]);
  assert.deepEqual(read("Our team lead cannot attend on March 10. Would March 12 at 11 AM ET suit you?"), ["interview", "moved", "2026-03-12", "11:00"]);
  assert.deepEqual(read("I need to postpone our call. Could you send me a few times that work?"), ["interview", "moved", undefined, undefined]);
  assert.deepEqual(read("Your interview scheduled for March 10 at 2:00 PM has been cancelled."), ["interview", "cancelled", "2026-03-10", "14:00"]);
  assert.equal(read("We have to cancel tomorrow's interview and will find another time.")[1], "cancelled");
  assert.equal(read("We are cancelling your interview because the position has been filled.")[0], "rejection");
  for (const text of [
    "We'd like to schedule a phone screen on March 12 at 3 PM ET. If you need to reschedule, reply to this email.",
    "Your interview is on March 12 at 3 PM ET. To cancel or reschedule this event, use the link below.",
    "Your interview is on March 12 at 3 PM ET. Please let us know if you cannot attend.",
    "We'd like to move you to the next round and set up a technical interview on March 12 at 3 PM ET.",
    "We have moved your application to the interview stage and will be in touch to schedule a call.",
  ])
    assert.equal(readMail(text, NOW).change, undefined, text);
});

test("the ways employers commonly word each kind of message", () => {
  const said = {
    rejection: [
      "Your profile was reviewed, and we've decided not to proceed to the next stage.",
      "We are unable to offer visa sponsorship for this role, so we can’t move your application ahead.",
      "We've decided to go in a different direction for this position.",
      "We have made the difficult decision to close this role due to a change in priorities.",
      "After review, we don't feel there's a match with this role right now.",
      "We will be proceeding with another candidate for this role.",
      "Unfortunately, this position is no longer available.",
      "We're sorry to let you know that we won't be able to invite you to interview.",
    ],
    interview: [
      "Reminder: Your interview with Globex is tomorrow at 3:00 PM CST.",
      "We need to reschedule your interview.",
      "Next step: a 45-minute technical interview with Dana Ito on March 9.",
      "Can you send me a few times that work for a quick chat this week?",
      "Are you free Tuesday at 2pm ET?",
      "I wanted to see if you have time to connect on Monday, March 9.",
      "Your phone screen has been moved to March 10 at 9:30 AM ET.",
      "You're invited: Technical Interview @ Mon Mar 9, 2026 1pm - 2pm (CST).",
    ],
    assessment: ["Your Online Assessment is ready. You have 5 days to finish.", "Globex has invited you to a pre-recorded interview. You have 3 days."],
    offer: ["We would like to offer you the role of AI Engineer.", "Your offer from Globex is ready to review and sign."],
    received: [
      "Thanks for applying! We'll contact you if we'd like to schedule an interview.",
      "Your application for Data Engineer at Initech has been submitted.",
      "Thank you for applying. We are unable to provide visa sponsorship for this role.",
      "We received your application. If the position is no longer available we will let you know.",
      "We have your application. Selected candidates complete an online assessment.",
    ],
    unknown: [
      "Thank you for your interview with our team yesterday. We expect to have an update by Friday.",
      "Could you confirm whether you will need visa sponsorship?",
      "New jobs that match your alert: ML Engineer at Hooli.",
    ],
  };
  for (const [kind, texts] of Object.entries(said)) for (const text of texts) assert.equal(readMail(text, NOW).kind, kind, text);
});

test("a confirmation that only describes what might happen is not a rejection or an assessment", () => {
  const r = readMail(
    "Thank you for applying! If we decide not to move forward, we will let you know. You may be asked to complete an online assessment. If your background is a match, we'd love to schedule a call.",
    NOW,
  );
  assert.equal(r.kind, "received");
});

test("an assessment's due time comes from a stated date or a number of days or hours", () => {
  const due = (text: string) => {
    const r = readMail(`Please complete the HackerRank coding challenge. ${text}`, NOW);
    assert.equal(r.kind, "assessment");
    return r.due && `${r.due.date} ${r.due.time}`;
  };
  assert.equal(due("Submit it by March 9 at 5pm."), "2026-03-09 17:00");
  assert.equal(due("Submit it by March 9 at 5pm PT."), convertStamp("2026-03-09T17:00", "America/Los_Angeles", undefined).replace("T", " "));
  assert.equal(due("Submit it before 10 March."), "2026-03-10 23:59");
  assert.equal(due("The link expires in 5 days."), "2026-03-09 12:00");
  assert.equal(due("You have 3 business days to finish."), "2026-03-09 12:00");
  assert.equal(due("The link is valid for 48 hours."), "2026-03-06 12:00");
  assert.equal(due("Good luck."), undefined);
});

test("interview invitations, offers and unrelated mail", () => {
  assert.equal(readMail("We'd like to schedule a 30-minute phone screen with you next week.", NOW).kind, "interview");
  assert.equal(readMail("We are thrilled to offer you the role of Platform Engineer.", NOW).kind, "offer");
  assert.equal(readMail("Our quarterly newsletter is out.", NOW).kind, "unknown");
});

test("an invitation's day, time, length, kind and link are read when it states one of each", () => {
  const round = (text: string) => readMail(`We would like to set up a call. ${text}`, NOW).round!;
  const at = (text: string) => [round(text).date, round(text).time, round(text).minutes];
  assert.deepEqual(readMail("Hi, we'd love to set up a 45 minute video call with the hiring manager on Tuesday, March 10 at 2:00 PM PT. Join: https://zoom.us/j/123?pwd=a.", NOW), {
    kind: "interview",
    quote: "Hi, we'd love to set up a 45 minute video call with the hiring manager on Tuesday, March 10 at 2:00 PM PT.",
    zone: "America/Los_Angeles",
    round: { date: "2026-03-10", time: "14:00", minutes: 45, kind: "hiring_manager", location: "https://zoom.us/j/123?pwd=a" },
  });
  assert.deepEqual(at("When: Tuesday Mar 10, 2026 2pm – 2:45pm (CST)"), ["2026-03-10", "14:00", 45]);
  assert.deepEqual(at("It is on 10 March from 11:30 - 12:15 PM."), ["2026-03-10", "11:30", 45]);
  assert.deepEqual(at("Date: March 10, 2026\nTime: 14:30 GMT\nLength: one hour"), ["2026-03-10", "14:30", 60]);
  assert.deepEqual(at("Does 9:30 a.m. ET on 3/10/2026 work?"), ["2026-03-10", "09:30", undefined]);
  assert.deepEqual(at("Sent: Wednesday, March 4, 2026 9:12 AM\n\nPlease confirm by Friday, March 6. The call is on March 10 at noon."), ["2026-03-10", undefined, undefined], "the sent date and the reply date are not the day");
  assert.deepEqual(at("We can do March 10 at 2pm or March 11 at 3pm."), [undefined, undefined, undefined], "a choice of days is left to the user");
  assert.deepEqual(at("Are you free on March 10 at 2pm or 4pm?"), ["2026-03-10", undefined, undefined], "a choice of times too");
  assert.equal(round("It is a technical interview.").kind, "technical");
  assert.equal(round("It is about the Member of Technical Staff role.").kind, undefined);
  assert.equal(readMail("Thank you for applying to Globex.", NOW).round, undefined);
});

test("the employer is matched by name or sender domain, the named title first", () => {
  const app = (jobId: number, company: string, title: string): MailCandidate => ({ jobId, company, title, stage: "applied" });
  const apps = [app(1, "Globex Inc.", "Data Scientist"), app(2, "Globex Inc.", "Platform Engineer"), app(3, "Initech Labs", "Analyst"), app(4, "Hooli", "Engineer")];
  const byName = matchApplications("About your Platform Engineer application at Globex.", apps);
  assert.deepEqual(byName.named.map((a) => a.jobId), [2, 1]);
  assert.deepEqual(byName.others.map((a) => a.jobId), [3, 4]);
  const byDomain = matchApplications("From: talent@careers.initechlabs.com\n\nHello there.", apps);
  assert.deepEqual(byDomain.named.map((a) => a.jobId), [3]);
  assert.deepEqual(matchApplications("Hoolihan says hi.", apps).named, []);
});

test("an employer that signs its name as one word is still matched", () => {
  const app = { jobId: 1, title: "ML Engineer", company: "Initech Labs & Co.", stage: "applied" as const };
  assert.equal(matchApplications("Thanks for applying to InitechLabs.", [app]).named.length, 1);
  assert.equal(matchApplications("Thanks for applying to Initech.", [app]).named.length, 0);
});

test("an assessment counts as a screen and exports as a block ending when it is due", () => {
  assert.equal(stageAfterScheduling("assessment", "applied"), "screening");
  assert.equal(stageAfterScheduling("assessment", "interviewing"), undefined);
  const ics = followUpsIcs([], 0, [{ id: 1, jobId: 2, at: "2026-03-09T17:00", minutes: 60, kind: "assessment", withWhom: "", location: "", notes: "", outcome: null, asked: [], title: "Analyst", company: "Globex" }]);
  assert.ok(ics.includes("DTSTART:20260309T160000"));
  assert.ok(ics.includes("DTEND:20260309T170000"));
  assert.ok(ics.includes("SUMMARY:Online assessment due: Analyst"));
});
