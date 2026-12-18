"use client";
import { useState } from "react";

/** S13-12 (18/12) · who owns an action or a finding: the post is picked in the list of the posts of the entity (it was typed by
 *  hand: a typo made a post that does not exist), or a person is named. When one of the two is needed, the form says so before
 *  it is sent (it used to come back as a full page "This was not saved"). */
export default function OwnerFields({ posts, people, roleLabel, role, required }: { posts: string[]; people: { id: string; display_name: string }[]; roleLabel: string; role?: string | null; required?: boolean }) {
  const [r, setR] = useState((role ?? "").toUpperCase()); const [p, setP] = useState("");
  const list = r && !posts.includes(r) ? [r, ...posts] : posts;
  return (
    <>
      <label><span className="mini">{roleLabel}</span>
        <select name="owner_role" className="inp mono" value={r} onChange={(e) => setR(e.target.value)} required={!!required && !p}>
          <option value="">—</option>{list.map((c) => <option key={c} value={c}>{c}</option>)}
        </select></label>
      <label><span className="mini">or person</span>
        <select name="owner_person" className="inp" value={p} onChange={(e) => setP(e.target.value)} required={!!required && !r}>
          <option value="">—</option>{people.map((x) => <option key={x.id} value={x.id}>{x.display_name}</option>)}
        </select></label>
    </>
  );
}
