"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { GradePicker } from "@/components/studentView/StudentViewSwitch";

export default function StudentViewPage() {
  const { user } = useAuth();
  const router = useRouter();
  return <GradePicker user={user} onClose={() => router.push("/facilitator")} />;
}
