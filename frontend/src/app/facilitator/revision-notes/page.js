"use client";

import LibraryBrowser from "@/components/library/LibraryBrowser";

export default function Page() {
  return (
    <LibraryBrowser portal="facilitator"
      title="Revision notes"
      intro="StadiSpace revision notes for every grade and learning area. Most open straight away; notes marked with a price are bought once with M-Pesa and stay yours."
    />
  );
}
