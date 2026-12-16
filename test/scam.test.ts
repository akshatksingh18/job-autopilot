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

test("ordinary mail and anti-fraud notes raise nothing", () => {
  for (const message of [
    "From: talent@example.com\nTo: sam.example@gmail.com\n\nWe'd like to schedule a phone screen. This was sent to sam.example@gmail.com.",
    "We will never ask you to pay an application fee or send bank details.",
    "If anyone asks you to pay a processing fee, it is not us.",
    "Beware of people who interview on Telegram and claim to be our hiring team.",
    "You don't need to send your social security number yet.",
    "We will check your laptop equipment on day one. Our app uses WhatsApp and Telegram.",
    "We reimburse the background check fee and provide all equipment.",
    "We will send the link to sam.example@gmail.com. We will email you at sam.example@gmail.com.",
  ])
    assert.deepEqual(scamWarnings(message), [], message);
});
