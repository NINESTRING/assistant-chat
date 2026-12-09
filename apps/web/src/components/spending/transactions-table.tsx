import Form from 'next/form';
import Link from 'next/link';
import { Empty } from '@/components/empty';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { Transaction } from '@/lib/api-types';
import { CATEGORIES } from '@/lib/categories';
import { formatWon } from '@/lib/format';
import type { SpendingParams } from '@/lib/search-params';

/** API가 한 번에 주는 최대 건수(`/spending/transactions`의 limit 상한). */
export const TRANSACTIONS_LIMIT = 200;

/**
 * 거래 필터. 클라이언트 상태 없이 GET 폼으로 쿼리를 바꾼다. next/form이라 제출이 클라이언트 이동이다(문서를 다시 불러오면
 * 대화 패널이 내려가 진행 중인 답변이 끊긴다). 카테고리는 네이티브 <select>: shadcn Select(Base UI)는
 * 클라이언트 컴포넌트라 서버에서 그리는 GET 폼에 값을 싣는 것을 따로 확인해야 해서, 그냥 제출되는 쪽을 골랐다.
 */
export function TransactionsFilter({ params }: { params: SpendingParams }) {
  return (
    <Form role="search" action="/spending" className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="month" value={params.month} />
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        시작일
        <Input type="date" name="from" defaultValue={params.from} className="w-40" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        종료일
        <Input type="date" name="to" defaultValue={params.to} className="w-40" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        카테고리
        <select
          name="category"
          defaultValue={params.category ?? ''}
          className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        >
          <option value="">전체</option>
          {CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        가맹점
        <Input name="text" defaultValue={params.text} maxLength={100} placeholder="예: 스타벅스" className="w-44" />
      </label>
      <Button type="submit">검색</Button>
      <Link href={`/spending?month=${params.month}`} className="h-8 px-2 text-sm leading-8 text-muted-foreground underline-offset-4 hover:underline">
        초기화
      </Link>
    </Form>
  );
}

/** 거래 목록. 금액은 API 값 그대로(환불은 `-4,500원`), 최신순. */
export function TransactionsTable({ transactions }: { transactions: Transaction[] }) {
  if (transactions.length === 0) return <Empty />;
  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>날짜</TableHead>
            <TableHead>가맹점</TableHead>
            <TableHead>카테고리</TableHead>
            <TableHead>카드</TableHead>
            <TableHead className="text-right">금액</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {transactions.map((transaction) => (
            <TableRow key={transaction.id}>
              <TableCell className="tabular-nums">{transaction.date}</TableCell>
              <TableCell>
                {transaction.merchant}
                {transaction.memo && <span className="text-muted-foreground"> · {transaction.memo}</span>}
              </TableCell>
              <TableCell>{transaction.category}</TableCell>
              <TableCell className="text-muted-foreground">{transaction.card ?? ''}</TableCell>
              <TableCell className="text-right tabular-nums">{formatWon(transaction.amount)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {transactions.length >= TRANSACTIONS_LIMIT && (
        <p className="pt-2 text-xs text-muted-foreground">최근 {TRANSACTIONS_LIMIT}건까지 보입니다. 기간을 좁혀 보세요.</p>
      )}
    </>
  );
}
