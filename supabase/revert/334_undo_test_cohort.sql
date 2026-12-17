-- Undo migration 334's step 1 (owner: «ارجع كل شي زي ماكان»): these 15 accounts were real (is_test = false)
-- before 2026-12-17. Run as the database owner. The launch phase is switched back from /admin/launch.
update public.profiles set is_test = false where id in (
  'dc72816d-df48-408e-b39c-02a13c9591e3', '4ff678c8-4ccc-4167-a7f6-831e046d92d0', 'aeb81df2-1cfc-4f21-9d55-c5e43444c5dc',
  '91b3fc05-250f-494e-8a94-e8182d6e7f2e', 'b38c368b-d0e4-45cd-bd87-ebef58f018fe', 'acda5a2b-d095-4ba8-af48-e68fbc0727a6',
  '37ee5471-5c93-4b00-9f2d-dbd6789f0b52', '3c91b4db-189a-4ba9-b1da-6b5d157c395a', '15b9c819-5a21-467c-a82b-c9ba2f67b49d',
  '4838a16d-fe42-41a8-98ef-a7ce450c3415', '63870bc7-555d-4d0f-a2e8-e73e99af0e9b', 'd922aee7-4d49-40af-b5d7-c22d39a70c61',
  '3ad0fec4-0dd9-416e-9e35-673db650b72b', '5f1374df-9a41-4a49-bac9-0da302142428', 'd3474aae-7396-412e-a898-94c8cf9524ff');
