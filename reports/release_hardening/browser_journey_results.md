# Browser journey results

The in-app browser used a uniquely named local Compose lab with synthetic records. No production account or provider credential was used. The tab was closed after testing.

| Journey | Result | Observed evidence |
| --- | --- | --- |
| Registration | Passed | Create Account navigated to the dashboard |
| Login and logout | Passed | Logout reached login; login returned to the populated dashboard |
| Dashboard | Passed | Income INR 5000, expense INR 250, net INR 4750 and savings rate 95% |
| Add expense | Passed | Synthetic lunch appeared in the transaction list |
| Edit expense | Defect found and fixed | The date changed from 20 Dec to 19 Dec on edit. The form now formats stored timestamps in the reporting timezone. Regression test passed. The updated image was built, but the fixed browser edit was not rerun. |
| Delete expense | Not verified | Browser deletion was not performed |
| Income entry | Passed | Synthetic salary appeared and totals matched |
| Categorisation | Partially verified | Category creation succeeded. Manual expense displayed Uncategorized; automatic categorisation was not verified in this journey. |
| Receipt upload | Partially verified | Synthetic image uploaded and showed waiting then failed with OCR provider not configured. Successful extraction and review were not verified. |
| Analytics | Passed | Chart and expense total rendered from the synthetic account |
| Assistant | Passed for deterministic question | Asked monthly spending and received INR 250 with backend figures. Live provider was not configured. |
| Notifications | Partially verified | Panel opened and displayed no outstanding items. Delivery of a budget alert was not verified in browser. |
| Goal creation | Passed | INR 30000 of INR 80000, 37.5%, INR 50000 remaining |

The browser console inspection returned no warning or error entries. This does not establish complete network-error coverage. The browser tool did not support a comprehensive network trace. The synthetic receipt image is a workflow fixture only.
