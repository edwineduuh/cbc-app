import Link from "next/link";
import LegalPage, { Contact } from "@/components/LegalPage";

export const metadata = {
  title: "Terms of use | StadiSpace",
  description: "The rules for using StadiSpace, for learners, parents and teachers.",
};

export default function TermsPage() {
  return (
    <LegalPage
      current="/terms"
      title="Terms of use"
      intro="These terms are the agreement between you and StadiSpace when you use stadispace.co.ke. Please read them. By creating an account or using StadiSpace, you agree to them."
    >
      <section>
        <h2>1. What StadiSpace is</h2>
        <p>
          StadiSpace is a learning website for the Kenyan Competency Based Curriculum (CBC), Grades 4 to 11.
          Learners practise with quizzes that are marked straight away, read revision notes, play StadiSpace
          Trivia and can book live lessons. Teachers (facilitators) use it to prepare assessments, schemes of
          work, lesson plans and records of work.
        </p>
        <p>
          StadiSpace helps with learning. It does not replace school, a teacher, or official KNEC
          examinations, and it does not promise any particular result.
        </p>
      </section>

      <section>
        <h2>2. Your account</h2>
        <ul>
          <li>Give true details when you sign up, and keep your password to yourself.</li>
          <li>One account is for one person. Don&apos;t share it or sell it.</li>
          <li>You are responsible for what happens on your account. If you think someone else is using it, tell us straight away.</li>
          <li>We may ask you to confirm your email address before some features work.</li>
        </ul>
      </section>

      <section>
        <h2>3. Learners under 18</h2>
        <p>
          Most learners on StadiSpace are children. If you are under 18, a parent or guardian must agree to
          you using StadiSpace and to these terms. We ask for a parent&apos;s phone number so they can receive
          progress updates and payment receipts. Parents and guardians are responsible for how their child
          uses StadiSpace and for any payment made for them.
        </p>
      </section>

      <section>
        <h2>4. Free use and paid plans</h2>
        <ul>
          <li>A new learner gets full access for their first 5 quizzes, used within 14 days (once per parent phone number). After that, every learner can take one free quiz a day.</li>
          <li>Paid plans (Weekly, Monthly and Termly) unlock unlimited quizzes and Premium revision material for the time you paid for. The current prices are shown on the <Link href="/subscribe">plans page</Link>.</li>
          <li>Some documents have their own price. You buy them once and keep access to them.</li>
          <li>Payment is by M-Pesa. Plans do <strong>not</strong> renew by themselves: nothing is taken from your M-Pesa unless you approve a payment.</li>
        </ul>
        <p>
          Our <Link href="/refunds">Payments &amp; refunds</Link> page explains what happens if a payment goes wrong.
        </p>
      </section>

      <section>
        <h2>5. Marking</h2>
        <p>
          Written answers are marked automatically, partly by automated services, against a marking
          scheme. Automatic marking is usually right but can make mistakes. If a mark looks wrong, tell us and
          we will check it. StadiSpace marks are for practice only; they are not official school or KNEC results.
        </p>
        <p>
          The same applies to the StadiSpace Tutor and to documents the teacher tools produce: check them before
          you rely on them or hand them out.
        </p>
      </section>

      <section>
        <h2>6. Using StadiSpace fairly</h2>
        <p>Please don&apos;t:</p>
        <ul>
          <li>copy, resell or publish our questions, notes or other material, or share paid documents with people who haven&apos;t bought them;</li>
          <li>try to get around payments, limits or locks, or get into accounts or parts of the site that aren&apos;t yours;</li>
          <li>use automated tools to download material or put heavy load on the site;</li>
          <li>post or upload anything unlawful, abusive or that belongs to someone else without their permission;</li>
          <li>bully, threaten or embarrass other users, for example through names shown on Trivia leaderboards.</li>
        </ul>
      </section>

      <section>
        <h2>7. Who owns what</h2>
        <p>
          The questions, notes, designs and software on StadiSpace belong to StadiSpace or the people who
          licensed them to us. You may use them for your own learning or teaching.
        </p>
        <p>
          Teachers keep the rights to material they upload. By uploading it, you let us store it and use it to
          provide the service to you. Documents the teacher tools make for you are yours to use in your teaching.
        </p>
      </section>

      <section>
        <h2>8. Live lessons</h2>
        <p>
          Live lessons take place on Zoom with a real teacher. Zoom&apos;s own terms apply while you are in a
          lesson. Learners should behave as they would in class. We may remove anyone who disrupts a lesson.
        </p>
      </section>

      <section>
        <h2>9. When we can suspend or close an account</h2>
        <p>
          We may suspend or close an account that breaks these terms, is used for fraud, or puts other users at
          risk. Where we can, we will tell you why first. You can stop using StadiSpace at any time and delete
          your account yourself in Settings (see our <Link href="/privacy">Privacy policy</Link>).
        </p>
      </section>

      <section>
        <h2>10. Our responsibility</h2>
        <p>
          We work to keep StadiSpace accurate and available, but it may sometimes be down for maintenance or
          have errors. As far as the law allows, StadiSpace is not responsible for indirect losses such as
          missed exams or lost opportunities. Nothing in these terms takes away your rights under Kenyan law,
          including the Consumer Protection Act.
        </p>
      </section>

      <section>
        <h2>11. Changes to these terms</h2>
        <p>
          We may update these terms as StadiSpace changes. We will change the date at the top and, for
          important changes, tell you on the site or by email before they apply. If you keep using StadiSpace
          after a change, the new terms apply.
        </p>
      </section>

      <section>
        <h2>12. Law and disputes</h2>
        <p>
          These terms are governed by the laws of Kenya. If something goes wrong, please talk to us first; most
          problems can be sorted quickly. If we can&apos;t agree, the courts of Kenya will decide.
        </p>
      </section>

      <section>
        <h2>13. Contact us</h2>
        <p>
          Questions about these terms? <Contact />.
        </p>
      </section>
    </LegalPage>
  );
}
