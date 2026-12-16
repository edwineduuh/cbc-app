import { redirect } from "next/navigation";

// Questions are written from the question bank (New Question).
export default function CreateQuestion() {
  redirect("/admin/questions");
}
