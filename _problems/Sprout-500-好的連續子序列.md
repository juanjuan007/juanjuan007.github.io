---
layout: post
title: "500-好的連續子序列"
tags: ["Sprout"]
---

> 20260912

[Sprout 500](https://tioj.sprout.tw/problems/500/)

<br>

**題敘**

給定一個 $[1,N]$ 的排列 $A$。

求有多少個區間 $[l,r]$ 滿足該區間是一段連續的正整數排列。

$1 \leq N \leq 5\times 10^{5}$。


<br>

**思路**

要找的區間 $[l,r]$，條件可以轉換為 $max(a_{l},a_{l+1},...,a_{r}) - min(a_{l},a_{l+1},...,a_{r}) = r-l$，移向得 $max(a_{l},a_{l+1},...,a_{r}) - min(a_{l},a_{l+1},...,a_{r}) - r + l = 0$。

考慮枚舉右端點，計數有幾個左端點符合，加總即是答案。

在上述式子中，區間最值可以用 monotonic stack 來找出被影響的區間並修改、$l$ 是一個常數、$r$ 也需透過區間加值來完成。

換句話說，要一個能支援區間加值、查詢 $0$ 個數資料結構。

&lt;M一&gt;

分塊

Time : $O(N sqrt(n) \log N)$

但會 TLE。

<br>

Code :

```cpp
#include<bits/stdc++.h>
using namespace std;

#define int long long 

int n,sqn;
vector<int>add;

vector<vector<int>>nums,srt;

void push(int id){
    if(add[id]==0) return;
    for(int &i:nums[id]) i += add[id];
    for(int &i:srt[id]) i += add[id];
    add[id] = 0;
}

void rebuild(int id){
    srt[id] = nums[id];
    sort(srt[id].begin(),srt[id].end());
}

void update(int ql,int qr,int x){
    int bl = ql/sqn,br = qr/sqn;
    if(bl==br){
        push(bl);
        for(int i=ql%sqn;i<=qr%sqn;i++)
            nums[bl][i] += x;
        rebuild(bl);
        return;
    }
    push(bl);
    for(int i=ql%sqn;i<nums[bl].size();i++)
        nums[bl][i]+=x;
    rebuild(bl);

    for(int b=bl+1;b<br;b++)
        add[b]+=x;

    push(br);
    for(int i=0;i<=qr%sqn;i++)
        nums[br][i]+=x;
    rebuild(br);
}

int query(int ql,int qr){
    int bl = ql/sqn, br = qr/sqn;

    int ans = 0;

    if(bl==br){
        push(bl);
        for(int i=ql%sqn;i<=qr%sqn;i++)
            if(nums[bl][i]==0)
                ans++;
        return(ans);
    }

    push(bl);
    for(int i=ql%sqn;i<(int)nums[bl].size();i++)
        if(nums[bl][i]==0)
            ans++;

    for(int b=bl+1;b<br;b++){
        int x=-add[b];

        ans += upper_bound(srt[b].begin(),srt[b].end(),x)
             - lower_bound(srt[b].begin(),srt[b].end(),x);
    }

    push(br);
    for(int i=0;i<=qr%sqn;i++)
        if(nums[br][i]==0)
            ans++;

    return ans;
}

void slove(){
    cin>>n;
    sqn = sqrt(n) + 1;

    vector<int>a(n);
    nums.assign(sqn,{});
    stack<int>st1,st2;

    for(int i=0;i<n;i++){
        cin>>a[i];
        int p = i/sqn;
        nums[p].push_back(0);
    }

    srt = nums;
    for(int i=0;i<sqn;i++)
        sort(srt[i].begin(),srt[i].end());

    add.assign(sqn,{});
    int ans = 0;
    for(int i=0;i<n;i++){
        if(i>0) update(0,i-1,-1);
        
        int nw = i;
        while(!st1.empty() && a[st1.top()] < a[i]){
            int top = st1.top();
            st1.pop();
            int left = st1.empty() ? 0 : st1.top() + 1;
            update(left, top, a[i] - a[top]);
        }
        
        nw = i;
        while(!st2.empty() && a[st2.top()] > a[i]){
            int top = st2.top();
            st2.pop();
            int left = st2.empty() ? 0 : st2.top() + 1;
            update(left, top, -a[i] + a[top]);
        }
        st1.push(i); st2.push(i);

        ans += query(0,i);
    }
    cout<<ans<<"\n";
}

signed main(){
    ios::sync_with_stdio(0),cin.tie(0);
    int t; cin>>t;
    while(t--) slove();
}
```

<br>

&lt;M二&gt;

線段樹

觀察到每個值必定非負，直接維護區間最小值及出現次數即可。

Time : $O(N \log N)$

<br>

Code:

```cpp
#include<bits/stdc++.h>
using namespace std;

#define int long long 

struct Node{
    int mini,cnt,tag;
};

vector<Node>seg;

int get(int id){
    return(seg[id].mini + seg[id].tag);
}

void pull(int id){
    int a = get(id*2+1) , b = get(id*2+2);
    seg[id].mini = min(a,b); seg[id].tag = 0;
    if(a < b) seg[id].cnt = seg[id*2+1].cnt;
    else if(a>b) seg[id].cnt = seg[id*2+2].cnt;
    else seg[id].cnt = seg[id*2+1].cnt + seg[id*2+2].cnt;
}

void push(int id){
    seg[id*2+1].tag += seg[id].tag;
    seg[id*2+2].tag += seg[id].tag;
    seg[id].mini = get(id);
    seg[id].tag = 0;
}

void update(int ql,int qr,int v,int l,int r,int id){
    if(qr<l || r<ql) return;
    if(ql<=l && r<=qr){
        seg[id].tag += v;
        return;
    }
    int m = (l+r)/2;
    push(id);
    update(ql,qr,v,l,m,id*2+1);
    update(ql,qr,v,m+1,r,id*2+2);
    pull(id);
}

int query(int ql,int qr,int l,int r,int id){
    if(qr<l || r<ql) return(0);
    if(ql<=l && r<=qr){
        if(get(id)==0) return(seg[id].cnt);
        return(0);
    }
    push(id);
    int m = (l+r)/2;
    return(query(ql,qr,l,m,id*2+1) + query(ql,qr,m+1,r,id*2+2));
}


void slove(){
    int n; cin>>n;
    seg.assign(4*n,{0,1,0});
    
    int res = 0;    
    vector<int>a(n);
    stack<int>st1,st2;
    for(int i=0;i<n;i++){
        cin>>a[i];
        
        update(0,i-1,-1,0,n-1,0);

        while(!st1.empty() && a[i] > a[st1.top()]){
            int p = st1.top(); st1.pop();
            update((st1.empty()?0:st1.top()+1),p,a[i]-a[p],0,n-1,0);
        }

        while(!st2.empty() && a[i] < a[st2.top()]){
            int p = st2.top(); st2.pop();
            update((st2.empty()?0:st2.top()+1),p,a[p]-a[i],0,n-1,0);
        }

        st1.push(i); st2.push(i);
    
        res += query(0,i,0,n-1,0);
    }
    cout<<res<<"\n";
}


signed main(){
    int t; cin>>t;
    while(t--) slove();
    return(0);
}
```

