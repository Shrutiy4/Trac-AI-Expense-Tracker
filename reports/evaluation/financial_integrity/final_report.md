# Financial integrity

The disposable MongoDB integration run exercised controlled INR and USD records, two time zones, an empty period, duplicate fingerprint rejection, negative expense validation and recurrence boundaries. The recorded January total is 150 + 250 + 500 + 200 + 100 + 300 = 1500 INR. The comparison window contains 100 + 300 + 150 + 50 + 25 = 625 INR. The difference is 875 INR, or 140% of 625.

The Asia/Kolkata January window includes the 25 INR boundary record and excludes the February 2 local record. The functional test suite passed 160/160 before the subsequent assistant comparison fix and notification persistence test. See the final regression report for later targeted results. These checks do not establish completeness of a real bank feed or validate currency conversion.
