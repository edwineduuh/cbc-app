import Link from "next/link";
import LegalPage, { Contact } from "@/components/LegalPage";

export const metadata = {
  title: "Payments & refunds | StadiSpace",
  description: "How paying for StadiSpace works, and what happens if a payment goes wrong.",
};

export default function RefundsPage() {
  return (
    <LegalPage
      current="/refunds"
      title="Payments & refunds"
      intro="How paying for StadiSpace works, and what we do when something goes wrong."
    >
      <section>
        <h2>1. How paying works</h2>
        <ul>
          <li>You pay with M-Pesa. We send a prompt to your phone and you approve it with your PIN.</li>
          <li>A plan starts as soon as the payment is confirmed: Weekly lasts 7 days, Monthly 30 days and Termly 90 days. Current prices are on the <Link href="/subscribe">plans page</Link>.</li>
          <li>Plans <strong>never renew automatically</strong>. When a plan ends, you go back to one free quiz a day until you choose to pay again.</li>
          <li>A document with its own price is bought once and stays in your library. It is not part of a plan.</li>
          <li>Live lessons are paid per session.</li>
        </ul>
      </section>

      <section>
        <h2>2. When we put it right</h2>
        <p>Contact us and we will either give you what you paid for or refund you to M-Pesa if:</p>
        <ul>
          <li>money left your M-Pesa but your plan or document didn&apos;t unlock;</li>
          <li>you were charged twice for the same thing;</li>
          <li>you were charged the wrong amount;</li>
          <li>StadiSpace was down for a long stretch of your plan, so you couldn&apos;t use what you paid for;</li>
          <li>we cancelled a live lesson you paid for (we will offer another time first).</li>
        </ul>
      </section>

      <section>
        <h2>3. Changing your mind</h2>
        <p>
          If you paid for a plan by mistake and haven&apos;t taken any quizzes on it, contact us within 48 hours
          and we will refund you. Once a plan has been used, or a document has been opened, we can&apos;t refund
          it, because the material has already been made available to you.
        </p>
      </section>

      <section>
        <h2>4. How to ask</h2>
        <p>
          <Contact cap />. Please have the M-Pesa message ready (the reference code and the phone number that paid).
          We aim to reply within one working day. Approved refunds are sent back to the M-Pesa number that paid,
          usually within 7 days.
        </p>
      </section>

      <section>
        <h2>5. Your rights</h2>
        <p>
          This page doesn&apos;t take away any rights you have under Kenyan consumer law. See also our{" "}
          <Link href="/terms">Terms of use</Link>.
        </p>
      </section>
    </LegalPage>
  );
}
