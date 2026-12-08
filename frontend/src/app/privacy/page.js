import Link from "next/link";
import LegalPage, { Contact } from "@/components/LegalPage";

export const metadata = {
  title: "Privacy policy | StadiSpace",
  description: "What StadiSpace collects, why, who it is shared with, and your rights.",
};

export default function PrivacyPage() {
  return (
    <LegalPage
      current="/privacy"
      title="Privacy policy"
      intro="This policy explains what personal information StadiSpace collects, why we need it, who we share it with and what you can ask us to do with it. We follow Kenya's Data Protection Act, 2019. Many of our users are children, so we collect as little as we can."
    >
      <section>
        <h2>1. What we collect</h2>
        <p><strong>When you sign up:</strong></p>
        <ul>
          <li>your name, email address, username and password (the password is stored scrambled, so we can&apos;t read it);</li>
          <li>for learners: grade, and a parent or guardian&apos;s phone number (and email, if given);</li>
          <li>for teachers: optionally your school name;</li>
          <li>if you sign in with Google or Microsoft: your name and email from that account. We never see your Google or Microsoft password.</li>
        </ul>
        <p><strong>When you use StadiSpace:</strong></p>
        <ul>
          <li>your quiz answers, marks, streaks and progress;</li>
          <li>questions you ask the StadiSpace Tutor (passed to an automated service to answer; we don&apos;t keep the conversation);</li>
          <li>Trivia games, points and badges;</li>
          <li>documents teachers make or upload in the teacher tools;</li>
          <li>basic technical records needed to run the site securely, such as when you last signed in.</li>
        </ul>
        <p><strong>When you pay:</strong> the M-Pesa phone number used, the amount, the plan or document, and the M-Pesa reference. We never see your M-Pesa PIN.</p>
      </section>

      <section>
        <h2>2. Why we use it</h2>
        <ul>
          <li>to run your account and show the right grade and material;</li>
          <li>to mark answers and show progress to you and, for learners, to your parent or guardian;</li>
          <li>to take payments, send receipts and unlock what you paid for;</li>
          <li>to send messages you need, such as email confirmation, password resets and payment confirmations;</li>
          <li>to keep StadiSpace safe, stop fraud and fix problems;</li>
          <li>to improve questions and marking, using results that are combined and not tied to a named person.
            For example, we count how many learners get a question right and which wrong answers are common, so hints
            and feedback can target common mistakes. These counts never include names;</li>
          <li>to build your own revision cards from questions you got wrong, which only you see.</li>
        </ul>
        <p>
          We do <strong>not</strong> sell personal information, and we do not show adverts or use advertising trackers.
        </p>
      </section>

      <section>
        <h2>3. Who we share it with</h2>
        <p>Only with companies that help us run StadiSpace, and only what each one needs:</p>
        <ul>
          <li><strong>Payments:</strong> IntaSend, to send the M-Pesa prompt and confirm payment.</li>
          <li><strong>SMS:</strong> Africa&apos;s Talking, to text payment confirmations and progress updates to parents.</li>
          <li><strong>Email:</strong> Resend, to deliver emails from us.</li>
          <li>
            <strong>Marking and the Tutor:</strong> automated services (such as OpenAI, Anthropic, Google and DeepSeek)
            receive the question, the marking scheme and the answer text so they can mark it or reply. We do not
            send them your name or contact details.
          </li>
          <li><strong>Hosting:</strong> the providers that host our website and database.</li>
          <li><strong>Sign-in:</strong> Google or Microsoft, if you choose to sign in with them.</li>
          <li><strong>Live lessons:</strong> Zoom, when you join a lesson.</li>
        </ul>
        <p>
          Some of these companies store data outside Kenya. We only use providers that protect it properly, as
          the Data Protection Act requires. We will also share information if the law requires us to, or to
          protect a child&apos;s safety.
        </p>
      </section>

      <section>
        <h2>4. What other users can see</h2>
        <p>
          Trivia leaderboards show only a first name and first initial, never full names or contact details.
          You can hide yourself from leaderboards at any time. Your marks and answers are not shown to other
          learners.
        </p>
      </section>

      <section>
        <h2>5. Children</h2>
        <p>
          A learner under 18 should only use StadiSpace with a parent or guardian&apos;s agreement. Parents can
          ask to see, correct or delete their child&apos;s information at any time by contacting us. If we learn
          that we hold a child&apos;s information without that agreement, we will delete it.
        </p>
      </section>

      <section>
        <h2>6. How long we keep it</h2>
        <p>
          We keep your account information for as long as your account is open. When you delete your account
          (in <Link href="/settings">Settings</Link>, or by asking us), your personal information is erased
          straight away. We keep payment records (amount, date and M-Pesa reference, without your phone number)
          for as long as Kenyan tax law requires, usually up to 7 years.
        </p>
      </section>

      <section>
        <h2>7. Your rights</h2>
        <p>Under the Data Protection Act you can ask us to:</p>
        <ul>
          <li>tell you what information we hold about you and give you a copy;</li>
          <li>correct anything that is wrong (you can change your name and grade yourself in <Link href="/settings">Settings</Link>);</li>
          <li>delete your account and information (you can do this yourself in <Link href="/settings">Settings</Link>, under Danger Zone);</li>
          <li>stop using your information for a particular purpose.</li>
        </ul>
        <p>
          To do any of these, <Contact />. We may ask you to prove the account is yours, and we will reply within
          the time the law allows. If you are unhappy with how we handle your information, you can complain to
          the Office of the Data Protection Commissioner (<a href="https://www.odpc.go.ke" rel="noopener noreferrer" target="_blank">odpc.go.ke</a>).
        </p>
      </section>

      <section>
        <h2>8. Keeping it safe</h2>
        <p>
          Information travels to and from StadiSpace encrypted (https), passwords are stored scrambled, and only
          staff who need it can see account details. No system is perfectly secure; if a breach ever puts your
          information at risk, we will tell you and the Data Protection Commissioner as the law requires.
        </p>
      </section>

      <section>
        <h2>9. Cookies and storage</h2>
        <p>
          StadiSpace stores a small sign-in token in your browser so you stay signed in. We don&apos;t use
          advertising or tracking cookies.
        </p>
      </section>

      <section>
        <h2>10. Changes</h2>
        <p>
          If we change this policy we will update the date at the top and, for important changes, tell you on
          the site or by email.
        </p>
      </section>

      <section>
        <h2>11. Contact us</h2>
        <p>Questions about your information? <Contact />.</p>
      </section>
    </LegalPage>
  );
}
