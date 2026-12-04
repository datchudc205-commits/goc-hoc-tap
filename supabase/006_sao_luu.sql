-- =====================================================================
--  GÓC HỌC TẬP – Nâng cấp 6: sao lưu & dọn ảnh
--  Cho người giao bài (và admin) xoá ảnh trong thư mục của học sinh mình,
--  để xoá bài / dọn ảnh thừa thì ảnh cũng được xoá theo (trước đây chỉ chính em xoá được).
--  Chạy SAU 005_de_bai_tro_choi.sql. Chạy lại nhiều lần được.
-- =====================================================================
drop policy if exists "bai_lam_delete" on storage.objects;
create policy "bai_lam_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'bai-lam'
         and ((storage.foldername(name))[1] = auth.uid()::text
              or public.is_my_student((storage.foldername(name))[1])
              or public.is_admin()));
