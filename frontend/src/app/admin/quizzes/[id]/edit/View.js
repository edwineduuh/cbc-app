"use client";

import { useRouteParams } from "@/lib/routeParams";
import QuizEditor from "@/components/admin/QuizEditor";

export default function EditQuizPage() {
  const { id } = useRouteParams("/admin/quizzes/:id/edit");
  return <QuizEditor key={id} id={id} />;
}
