import { test } from "node:test";
import assert from "node:assert/strict";
import { scamWarnings } from "../src/core/scam.ts";

const signs = (message: string) => scamWarnings(message).map((w) => w.sign);

test("asks for money are warned about with the sentence", () => {
  const [fee] = scamWarnings("Welcome aboard. Please pay a refundable training deposit before Monday.");
  assert.equal(fee?.sign, "fee");
  assert.equal(fee?.quote, "Please pay a refundable training deposit before Monday.");
  assert.deepEqual(signs("There is a processing fee of $40."), ["fee"]);
  assert.deepEqual(signs("Kindly purchase three gift cards for the client."), ["fee"]);
  assert.deepEqual(signs("We will send you a check to buy your laptop and other equipment."), ["money"]);
  assert.deepEqual(signs("You will purchase the equipment from our approved vendor."), ["money"]);
});

test("chat interviews, identity details, free mail and no interview", () => {
  assert.deepEqual(signs("Your interview will be held on Telegram with our hiring manager."), ["chat"]);
  assert.deepEqual(signs("Please add the manager on WhatsApp today."), ["chat"]);
  assert.deepEqual(signs("Reply with your date of birth and social security number."), ["details"]);
  assert.deepEqual(signs("From: Globex Careers <globex.hiring@gmail.com>\nSubject: Offer\n\nHello."), ["sender"]);
  assert.deepEqual(signs("Send your resume to globex.jobs@yahoo.com."), ["sender"]);
  assert.deepEqual(signs("Please contact our hiring manager at globex.hr@outlook.com."), ["sender"]);
  assert.deepEqual(signs("You were selected without an interview."), ["nointerview"]);
});

test("the thing asked for is enough, however the sentence is worded", () => {
  const cases: [string, string][] = [
    ["fee", "To register as our employee you have to pay 1,500 rupees as registration charges."],
    ["fee", "As your new boss I need a favour: get four $50 Steam cards from the shop."],
    ["money", "We'll overnight a check for $2,850. Deposit it by phone, then buy the printer from the store I will name."],
    ["money", "Keep $300 for yourself and wire the rest to the furniture company."],
    ["tasks", "Our platform pays you for liking videos."],
    ["tasks", "To cash out, first add 50 dollars to your wallet."],
    ["forward", "You will get parcels delivered to your home, check them and mail them to customers abroad."],
    ["forward", "Funds arrive in your account in the morning and you send them out by noon."],
    ["chat", "Get in touch with our coordinator Mr. Brown through Telegram: @globexdesk."],
    ["chat", "The hiring lead would like to talk to you on Signal today."],
    ["details", "Before we send the contract we need your bank login."],
    ["details", "Send a selfie holding your driving licence."],
    ["details", "Log in and send us the code that shows up on your phone."],
    ["remote", "Let our technician connect to your PC with AnyDesk."],
    ["nointerview", "There is no need for a call, you can start tomorrow."],
    ["toogood", "Earn $6,000 monthly working two hours a day from anywhere."],
  ];
  for (const [sign, message] of cases) assert.deepEqual(signs(message), [sign], message);
});

test("ordinary mail and anti-fraud notes raise nothing", () => {
  for (const message of [
    "From: talent@example.com\nTo: sam.example@gmail.com\n\nWe'd like to schedule a phone screen. This was sent to sam.example@gmail.com.",
    "We will never ask you to pay an application fee or send bank details.",
    "If anyone asks you to pay a processing fee, it is not us.",
    "Beware of people who interview on Telegram and claim to be our hiring team.",
    "You don't need to send your social security number yet.",
    "We will check your laptop equipment on day one. Our app uses WhatsApp and Telegram.",
    "We reimburse the background check fee and provide all equipment.",
    "Your background check is run by our partner, and Globex pays for it. Bring your passport on your first day for the I-9.",
    "The visa processing fee is ours. We would cover the lawyer too.",
    "Order the laptop you like and expense it. Paper checks are no longer issued.",
    "We look for a strong signal in system design. The interview is over Zoom; use the chat to share your code link.",
    "The take-home rates restaurants and returns the top three. Please spend no more than two hours on it.",
    "We reviewed the code you sent us. The contract pays $95 an hour for up to 20 hours a week.",
    "Please complete the direct deposit form in Workday once you have signed.",
    "We will send the link to sam.example@gmail.com. We will email you at sam.example@gmail.com.",
  ])
    assert.deepEqual(scamWarnings(message), [], message);
});
