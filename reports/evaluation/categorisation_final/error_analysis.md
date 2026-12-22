# Error analysis

At seed 42 the rules and hybrid each missed 12/156 rows. Inspect the confusion
matrices for class-level errors. The hybrid changes Other decisions and can
redistribute errors without improving total accuracy. The classifier uses
ordered keyword matches, so misleading or mixed descriptions can match an
earlier rule. These synthetic results cannot estimate error rates for unseen
bank formats or languages. Real-world errors require independent labels.
