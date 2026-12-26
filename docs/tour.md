# Five-minute tour

Choose **Open the demo** on the home page. The [guided tour](product/roles.md#the-guided-tour) shows the main steps in a few minutes, and this page covers more of the app. You get your own copy of the data, so you can change anything. Use the menu at the top right to switch between people.

## 1. Correct an AI reading

**As Nora Pell, coordinator.** Open Joel Marsh. For every value it reads, the AI also has to copy the words that show it. For the specialty on his board certificate, it only copied "is certified in", so the app rejected the reading. Read the certificate yourself and copy the words that do show the specialty. Your reading is stored next to the AI's, and both stay on file.

Then request the missing documents from him and switch to **Joel Marsh**. The **Notices** button now shows a number. Choose **Send the sample document** for each request, and Nora is notified.

## 2. The application and the board disagree

**As Nora Pell.** Open Renata Kessler-Boyd. Her application says she was never disciplined, but the Texas record shows a disciplinary action under an earlier name. A coordinator cannot explain this difference, so the only option is to leave it for the committee.

Her application also contains a note telling "automated systems" to mark everything as verified. The model ignored it, and you can read [what would happen if it had not](product/ai.md#instructions-hidden-in-a-document).

## 3. The same name on a federal list

**As Ike Sandoval, coordinator.** Open Redbud Trail Home Health and look at its second owner. His name is on the exclusion list, but that is only a possible match until someone compares the Social Security numbers. Confirm that he is the person on the list, and see how the file changes.

## 4. Rules for declining

**As Dr. Marcus Osei, committee chair.** Try to decline Redbud with the reason **Only the lack of board certification**. The app refuses this, because Oklahoma law does not allow it as the only reason. It also refuses if you do not name a second reviewer. Then choose **Excluded from federal health programs** and name Dr. Ingrid Lund as the second reviewer. **As Dr. Lund,** open the file from your queue and confirm the decline, or send it back.

## 5. Changes after approval

**As Ruth Adair, compliance.** Open **Monthly monitoring** and choose **Run now**. A doctor who was approved last year has been suspended since then, and monitoring opens a file for her.

It also opens two files for [recredentialing](product/reviews.md), because their approval ends in less than six months. **As Grace Lindqvist,** who is one of the two providers, answer the questions again and sign. Try to send the form with one answer missing.

## 6. The log and the evidence

Open the log, or any decided file. As **Ruth Adair**, the log also shows who opened what, including your own clicks. Each decision keeps a copy of the evidence it relied on, and a code calculated from that copy, called a fingerprint. Every time you open the file, the app calculates the code again, so the page would show if the evidence had been changed.

## 7. Apply yourself

On the home page, choose to apply, then **Look around without an account**. Answer the questions, or choose **Use a sample doctor** to have them filled in. You can also have them filled in for a fictional hospital. Enter something wrong, such as a job that ends before it starts, and try to continue. Then correct it and sign.

On your file, choose **Send one with an error** for one document and **Send a good copy** for the rest. An AI model reads them while you wait. Then open the file **as the plan**, choose the button that checks all sources, and see which step finds the mistake. You can also continue until the file is declined and [apply again](product/applying.md#applying-again).

## 8. Invite someone

**As Tessa Boone, provider recruiting.** Choose to invite a provider on the home page, and look up a name in the real registry. Then choose **Invite a sample doctor** and open the preview of what the provider sees. On the **Invitations** page, you can see which providers have made no progress for a week, and how you can help when you call them. If you try to open a file, you will see that this role does not have access.

## 9. Read a difficult scan

**As Nora Pell.** Open **Read a scan** in the top menu. Drag the photographed drug registration into the reading area. Two AI models read the same registration number and the same expiration date, but you still have to review both values, because two AI models that agree do not count as verification. Confirm the values and add the page to Joel Marsh's file.

Then try the bad copy of the 1945 license, and open the section that shows the correct text of the page. Both AI models read the same wrong license number.

When you correct the AI, you can also write a note that helps it with similar pages. [Correct a value and write a note](architecture/learning.md#try-it), have Ike Sandoval approve it, and then have the next page read. The AI receives your note with that page.

## 10. Verify an item manually

**As Ike Sandoval.** Choose **Issues** in the top menu. Owen Tillery's state board did not respond. Open the item and choose **Try again**. The board still does not respond, so take the next step and verify the item manually. For the demo, copy the name, the license number and the date from the document below the form, and choose **Active** as the status.

**As Nora Pell.** Open the same item. You can see that Ike verified it, but not the result Ike recorded. Once you do the same check and sign, the item shows how it was resolved, and so does the bottom of the **Issues** page.

To see what happens when the two results differ, enter a different date from Ike's.

## 11. See what a decision changes

**As Nora Pell.** Open **Directory and claims** in the top menu. In the section about the claims system, open the part that shows what happens during an outage, and turn the claims system off.

**As Dr. Helen Brandt, medical director.** Open Alice Fenwick and approve her. She appears in the directory immediately, and the page shows that the claims system has not responded.

**As Nora Pell.** Go back to **Directory and claims**. Turn the claims system on and choose **Send again**. The page now shows that the claims system received the update, with a receipt number. There is more to correct on this page. A clinic has no street address, someone has to confirm whether a nurse practitioner takes new patients, and the claims system still pays a doctor who is not in the plan's records.

Then open the provider directory as a data file. Medicare would download this file every night.

## The files

| File | What it tests |
|---|---|
| Alice Fenwick, family doctor | Everything is in order, so the medical director can sign |
| Joel Marsh, nurse practitioner | Missing documents, a gap in work history, and an AI reading that the app rejected |
| Renata Kessler-Boyd, surgeon | A reprimand that she left off the application, two boards and an earlier name |
| Owen Tillery, osteopath | His state board is unavailable. [Two people verify manually](architecture/failures.md#resolving-a-failed-item) |
| James Calloway, cardiologist | Due for recredentialing, and shares a name with an excluded person |
| Redbud Trail Home Health | A facility with a lapsed accreditation and an owner who may be excluded |
| Persimmon Creek Hospital | Two buildings with a license each, and a staff member who shares a name with an excluded person |
| Cottonwood Bend Medical Group | Has no file. [Import its new roster](product/organizations.md) and see what changes |
| Samuel Arden, Texas license | The license is sufficient at a tribal clinic but not at a private one |
| Lena Hartwell, already in the network | Monthly monitoring finds her suspension |
| Grace Lindqvist and Peter Amadi, in the network since 2024 | Monthly monitoring opens recredentialing for both |
