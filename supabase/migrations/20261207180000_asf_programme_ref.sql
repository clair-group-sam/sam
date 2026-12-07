-- the programme page adds the MSM reference itself: keep the reference to the record only
update audit_programmes set reference = 'ENR-ATO-01 Ed.2 Rev.5 (25/11/2026)' where entity = 'ASFFR' and reference = 'ENR-ATO-01 Ed.2 Rev.5 (25/11/2026), MSM §2.2.3';
